import { useCallback, useEffect, useRef } from 'react';
import { type EmitterSubscription } from 'react-native';
import type { AdyenActionComponent } from '../core';
import { EmbeddedComponentBus } from '../modules/embedded/EmbeddedComponentBus';
import { EmbeddedComponentProxy } from '../modules/embedded/EmbeddedComponentProxy';
import {
  startEventListeners,
  type EventHandlerRefs,
} from '../components/utils/startEventListeners';
import type { AdyenComponentContextType } from './useComponent';
import type { AdyenEventListener } from '../modules/base/EventListenerWrapper';

type ComponentSubscriptionManager = AdyenComponentContextType & {
  /** Start listening to a modal payment flow, replacing the listeners of any earlier one. */
  startModalListeners: (
    nativeComponent: AdyenEventListener & AdyenActionComponent
  ) => void;
};

/**
 * Listeners of the most recently started modal payment flow, shared by every `AdyenCheckout`.
 * Native modules run one modal flow at a time and emit its events untagged on an emitter
 * common to all of them, so listeners left over from an earlier flow would receive them too.
 */
let activeModalListeners: EmitterSubscription[] = [];

function removeActiveModalListeners() {
  activeModalListeners.forEach((s) => s.remove());
  activeModalListeners = [];
}

export function useSubscriptionManager(
  eventHandlerRefs: EventHandlerRefs
): ComponentSubscriptionManager {
  const subscriptions = useRef<Map<string, EmitterSubscription[]>>(new Map());
  const ownModalListeners = useRef<EmitterSubscription[] | undefined>(
    undefined
  );

  const startModalListeners = useCallback(
    (nativeComponent: AdyenEventListener & AdyenActionComponent) => {
      removeActiveModalListeners();
      activeModalListeners = startEventListeners(
        nativeComponent,
        eventHandlerRefs
      );
      ownModalListeners.current = activeModalListeners;
    },
    [eventHandlerRefs]
  );

  const subscribe = useCallback(
    (viewId: string) => {
      if (subscriptions.current.has(viewId)) return;
      EmbeddedComponentBus.subscribe(viewId);
      const proxy = new EmbeddedComponentProxy(EmbeddedComponentBus, viewId);
      const bag = startEventListeners(proxy, eventHandlerRefs, viewId);
      subscriptions.current.set(viewId, bag);
    },
    [eventHandlerRefs]
  );

  const unsubscribe = useCallback((viewId: string) => {
    const bag = subscriptions.current.get(viewId);
    bag?.forEach((s) => s.remove());
    subscriptions.current.delete(viewId);
    EmbeddedComponentBus.unsubscribe(viewId);
  }, []);

  function cleanup() {
    subscriptions.current.forEach((listeners, viewId) => {
      listeners.forEach((s) => s.remove());
      EmbeddedComponentBus.unsubscribe(viewId);
    });
    subscriptions.current.clear();

    // A later checkout may own the active listeners by now; leave those in place.
    if (ownModalListeners.current === activeModalListeners) {
      removeActiveModalListeners();
    }
    ownModalListeners.current = undefined;
  }

  useEffect(() => cleanup, []);

  return {
    subscribe,
    unsubscribe,
    startModalListeners,
  };
}
