import type { ReactiveController, ReactiveControllerHost } from "lit";

/**
 * Setpoints already sent to Home Assistant but not yet reported back.
 *
 * Many thermostats (cloud or polled integrations) take much longer than a few
 * seconds to confirm, so the chosen value is kept until the entity reports a
 * different setpoint than before. It is shared between cards, so the mini
 * card, its dialog and the full card always agree.
 */
interface Pending {
  value: number;
  /** Setpoint reported when the change was sent. */
  baseline: number | undefined;
  timer: number;
}

// Safety net for commands that never take effect: show the real value again
const GIVE_UP_MS = 2 * 60 * 1000;

const pending = new Map<string, Pending>();
const hosts = new Set<ReactiveControllerHost>();
const notify = () => hosts.forEach((h) => h.requestUpdate());

const drop = (entityId: string) => {
  clearTimeout(pending.get(entityId)?.timer);
  pending.delete(entityId);
};

export const holdSetpoint = (entityId: string, value: number, reported: number | undefined) => {
  // Several changes before a confirmation keep the original baseline
  const baseline = pending.has(entityId) ? pending.get(entityId)!.baseline : reported;
  drop(entityId);
  const timer = window.setTimeout(() => releaseSetpoint(entityId), GIVE_UP_MS);
  pending.set(entityId, { value, baseline, timer });
  notify();
};

export const releaseSetpoint = (entityId: string) => {
  drop(entityId);
  notify();
};

export const hasPendingSetpoint = (entityId: string) => pending.has(entityId);

/** Returns the setpoint to display given the one reported by Home Assistant. */
export const resolveSetpoint = (entityId: string, reported: number | undefined) => {
  const p = pending.get(entityId);
  if (!p) return reported;
  const confirmed = reported !== undefined && Math.abs(reported - p.value) < 0.05;
  // Any other new value means the device (or someone else) decided differently
  if (confirmed || reported !== p.baseline) {
    drop(entityId);
    return reported;
  }
  return p.value;
};

/** Re-renders the host whenever a pending setpoint changes. */
export class SetpointSubscription implements ReactiveController {
  constructor(private host: ReactiveControllerHost) {
    host.addController(this);
  }

  hostConnected() {
    hosts.add(this.host);
  }

  hostDisconnected() {
    hosts.delete(this.host);
  }
}
