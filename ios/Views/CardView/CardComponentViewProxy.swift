//
// Copyright (c) 2026 Adyen N.V.
//
// This file is open source and available under the MIT license. See the LICENSE file for more info.
//

import Adyen
import UIKit

@objc public protocol CardComponentViewProxyDelegate: AnyObject {
    func onLayoutChange(width: CGFloat, height: CGFloat)
}

/// Hosts a native `CardComponent` inside a React Native Fabric view.
///
/// Component creation and view-hierarchy attachment are decoupled because Fabric's mount lifecycle
/// delivers them in either order: props (triggering `performInitialization`) may arrive before or after
/// the proxy is added to a window. `attachChildViewControllerIfNeeded()` is called from both
/// `performInitialization` and `didMoveToWindow` to cover both cases; it is idempotent (`childVC.parent == nil` guard).
@objc(CardComponentViewProxy)
public final class CardComponentViewProxy: UIStackView {

    /// Resolves the merchant's `AdyenAppearance` style. Replaced in tests to simulate a host app without one.
    static var appearanceProvider: () -> DropInComponent.Style? = AdyenAppearanceLoader.findStyle

    private(set) var cardComponent: CardComponent?
    private var paymentMethodJSON: NSDictionary?
    private var configurationJSON: NSDictionary?
    private var hasComponent: Bool = false
    private var componentView: UIView?
    private var lastReportedHeight: CGFloat = 0
    @objc public var viewId: String?

    @objc public weak var delegate: CardComponentViewProxyDelegate?

    @objc override public init(frame: CGRect) {
        super.init(frame: frame)
        clipsToBounds = false
    }

    @available(*, unavailable)
    required init(coder _: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    @objc public func setPaymentMethod(_ paymentMethodJSON: String?) {
        guard let jsonString = paymentMethodJSON,
              let data = jsonString.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data) as? NSDictionary else {
            return
        }
        self.paymentMethodJSON = json
        initializeComponentIfNeeded()
    }

    @objc public func setConfiguration(_ configurationJSON: String?) {
        guard let jsonString = configurationJSON,
              let data = jsonString.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data) as? NSDictionary else {
            return
        }
        self.configurationJSON = json
        initializeComponentIfNeeded()
    }

    override public func layoutSubviews() {
        super.layoutSubviews()
        reportContentHeight()
    }

    @objc public func dispose() {
        ensureMainThread {
            self.performDispose()
        }
    }

    private func performDispose() {
        if let childVC = cardComponent?.viewController {
            childVC.willMove(toParent: nil)
            childVC.view.removeFromSuperview()
            childVC.removeFromParent()
        }
        componentView = nil
        cardComponent?.cancelIfNeeded()
        cardComponent = nil
        hasComponent = false
        paymentMethodJSON = nil
        configurationJSON = nil
        lastReportedHeight = 0
        if let viewId {
            EmbeddedComponentBusModule.shared?.dispose(viewId: viewId)
        }
        viewId = nil
    }

    // MARK: - Component initialization

    private func initializeComponentIfNeeded() {
        ensureMainThread { [weak self] in
            guard let self,
                  !self.hasComponent,
                  let paymentMethodJSON = self.paymentMethodJSON,
                  let configurationJSON = self.configurationJSON,
                  let viewId = self.viewId else {
                return
            }
            self.performInitialization(paymentMethodJSON, configurationJSON, viewId)
        }
    }

    private func performInitialization(_ paymentMethodJSON: NSDictionary, _ configurationJSON: NSDictionary, _ viewId: String) {
        self.hasComponent = true
        guard let componentBus = EmbeddedComponentBusModule.shared else {
            assertionFailure("EmbeddedComponentBusModule not initialized")
            return
        }

        let proxy = componentBus.register(viewId: viewId)
        do {
            let component = try createCardComponent(
                paymentMethodJSON: paymentMethodJSON,
                configurationJSON: configurationJSON,
                proxy: proxy
            )
            self.cardComponent = component
            proxy.validate = { [weak component] in component?.validate() ?? false }
            proxy.onSubmit = { [weak component] in component?.submit() }
            proxy.onStopLoading = { [weak component] in component?.stopLoading() }
            loadComponentView(component)
            attachChildViewControllerIfNeeded()
        } catch {
            self.hasComponent = false
            componentBus.unregister(viewId: viewId)
            componentBus.sendError(error: error)
            return
        }
    }

    private func createCardComponent(
        paymentMethodJSON: NSDictionary,
        configurationJSON: NSDictionary,
        proxy: EmbeddedComponentDelegateProxy
    ) throws -> CardComponent {
        let parser = RootConfigurationParser(configuration: configurationJSON)
        let context = try parser.fetchContext(session: BaseModule.session)
        let paymentMethod = try parseCardPaymentMethod(from: paymentMethodJSON)

        var cardConfig = CardConfigurationParser(
            configuration: configurationJSON,
            delegate: proxy
        ).configuration
        cardConfig.style = Self.appearanceProvider()?.formComponent ?? FormComponentStyle()
        let locale = BaseModule.session?.sessionContext.shopperLocale ?? parser.shopperLocale
        if let locale {
            cardConfig.localizationParameters = LocalizationParameters(enforcedLocale: locale)
        }

        let component = CardComponent(
            paymentMethod: paymentMethod,
            context: context,
            configuration: cardConfig
        )
        component.cardComponentDelegate = proxy
        component.delegate = proxy
        EmbeddedComponentBusModule.shared?.createActionHandlerIfNeeded(context: context, locale: locale)
        return component
    }

    // MARK: - View embedding

    private func loadComponentView(_ component: CardComponent) {
        let childVC = component.viewController
        _ = childVC.view // force load view
        componentView = childVC.view
        addArrangedSubview(childVC.view)
        disableNativeScrollingAndBouncing(in: childVC.view)
    }

    /// Attaches the child view controller to its parent if the proxy is already in the view hierarchy.
    /// Called both from `performInitialization` and `didMoveToWindow` to handle either ordering:
    /// component created before or after the proxy is added to the window.
    private func attachChildViewControllerIfNeeded() {
        guard let childVC = cardComponent?.viewController, childVC.parent == nil, let parentVC = parentViewController else { return }
        parentVC.addChild(childVC)
        childVC.didMove(toParent: parentVC)
        layoutIfNeeded()
    }

    override public func didMoveToWindow() {
        super.didMoveToWindow()
        if window != nil {
            attachChildViewControllerIfNeeded()
        }
    }

    private func disableNativeScrollingAndBouncing(in cardView: UIView) {
        if let formView: UIScrollView = cardView.findSubview() {
            formView.bounces = false
            formView.isScrollEnabled = false
            formView.alwaysBounceVertical = false
            formView.contentInsetAdjustmentBehavior = .never
            ignoreSafeArea(pinnedView: formView, in: cardView)
        } else if let stackView: UIStackView = cardView.findSubview(), let formView = stackView.superview {
            ignoreSafeArea(pinnedView: formView, in: cardView)
        }
    }

    /// The form is laid out for a full screen: its scroll view (or form view when the submit button is hidden) is pinned
    /// inside the safe area, and the layout margins of its views grow with the safe area. Embedded in a page, the card
    /// can sit in the bottom safe area (the home indicator area). The scroll view was then shorter than the form, which
    /// cut off the bottom of the form, and when the card mounted at or below the bottom edge of the screen, margins that
    /// followed the safe area kept its layout from settling, which hung the main thread. The page around the card handles
    /// the safe area, so the embedded form ignores it.
    private func ignoreSafeArea(pinnedView: UIView, in cardView: UIView) {
        if let container = pinnedView.superview {
            let guide = container.safeAreaLayoutGuide
            let pinnedToSafeArea = container.constraints.filter {
                ($0.firstItem === pinnedView && $0.secondItem === guide) || ($0.firstItem === guide && $0.secondItem === pinnedView)
            }
            NSLayoutConstraint.deactivate(pinnedToSafeArea)
            NSLayoutConstraint.activate(pinnedToSafeArea.map { constraint in
                let pinned = NSLayoutConstraint(
                    item: constraint.firstItem === guide ? container : pinnedView,
                    attribute: constraint.firstAttribute,
                    relatedBy: constraint.relation,
                    toItem: constraint.secondItem === guide ? container : pinnedView,
                    attribute: constraint.secondAttribute,
                    multiplier: constraint.multiplier,
                    constant: constraint.constant
                )
                pinned.priority = constraint.priority
                return pinned
            })
        }
        cardView.ignoreSafeAreaInLayoutMargins()
    }

    // MARK: - Layout reporting

    private var preferredContentSize: CGSize {
        guard let vc = cardComponent?.viewController else { return .zero }
        let size = vc.preferredContentSize
        if size.height > 0 {
            return size
        }
        guard let stackView: UIStackView = vc.view.findSubview() else { return .zero }
        let width = bounds.width > 0 ? bounds.width : UIScreen.main.bounds.width
        let targetSize = CGSize(width: width, height: UIView.layoutFittingCompressedSize.height)
        return stackView.systemLayoutSizeFitting(
            targetSize,
            withHorizontalFittingPriority: .required,
            verticalFittingPriority: .fittingSizeLevel
        )
    }

    private func reportContentHeight() {
        let size = preferredContentSize
        guard abs(size.height - lastReportedHeight) > 1 else { return }
        lastReportedHeight = size.height
        delegate?.onLayoutChange(width: size.width, height: size.height)
    }

    // MARK: - Helpers

    private func parseCardPaymentMethod(from dictionary: NSDictionary) throws -> CardPaymentMethod {
        guard let data = try? JSONSerialization.data(withJSONObject: dictionary, options: []),
              let paymentMethod = try? JSONDecoder().decode(CardPaymentMethod.self, from: data) else {
            throw ModuleException.paymentMethodNotFound(CardPaymentMethod.self)
        }
        return paymentMethod
    }
}
