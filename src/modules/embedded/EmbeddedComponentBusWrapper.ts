import type { AddressLookupItem, PaymentAction } from '../../core';
import { EventListenerWrapper } from '../base/EventListenerWrapper';
import type { EmbeddedNativeModule } from './EmbeddedComponentBus';

const REPEAT_TAP_WINDOW_MS = 500;

/**
 *  Communication bus for all embedded Native Modules.
 * */
export class EmbeddedComponentBusWrapper extends EventListenerWrapper<EmbeddedNativeModule> {
  name: string = 'AdyenComponentBus';
  private readonly blockedUntil = new Map<string, number>();

  subscribe(viewId: string): void {
    this.nativeModule.subscribe(viewId);
  }

  unsubscribe(viewId: string): void {
    this.blockedUntil.delete(viewId);
    this.nativeModule.unsubscribe(viewId);
  }

  submit(viewId: string): void {
    const now = Date.now();
    if (now < (this.blockedUntil.get(viewId) ?? 0)) return;
    this.blockedUntil.set(viewId, now + REPEAT_TAP_WINDOW_MS);
    this.nativeModule.submit(viewId);
  }

  markSubmitting(viewId: string): void {
    this.blockedUntil.set(viewId, Infinity);
  }

  handle(viewId: string, action: PaymentAction): void {
    this.nativeModule.handle(viewId, action);
  }

  hide(viewId: string, success: boolean, option?: { message?: string }): void {
    if (!success) this.blockedUntil.delete(viewId);
    this.nativeModule.hide(viewId, success, option);
  }

  update(viewId: string, results: AddressLookupItem[]): void {
    this.nativeModule.update(viewId, results);
  }

  confirm(
    viewId: string,
    success: boolean,
    body?: AddressLookupItem | { message?: string }
  ): void {
    this.nativeModule.confirm(viewId, success, body);
  }
}
