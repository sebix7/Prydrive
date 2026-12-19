import type { TransferDirection } from '../../shared/types';

type ReleaseListener = (releasedOwner: TransferDirection) => void;

/**
 * Shared mutual-exclusion gate for the single sequential transfer queue used by
 * downloads and uploads (Spec 016 FR-9). Only one manager may hold the Active
 * slot at a time; the other manager waits for a release notification.
 */
export class TransferQueueCoordinator {
  private activeOwner: TransferDirection | null = null;
  private readonly listeners: ReleaseListener[] = [];

  tryAcquire(owner: TransferDirection): boolean {
    if (this.activeOwner !== null) {
      return false;
    }
    this.activeOwner = owner;
    return true;
  }

  release(owner: TransferDirection): void {
    if (this.activeOwner !== owner) {
      return;
    }
    this.activeOwner = null;
    for (const listener of [...this.listeners]) {
      try {
        listener(owner);
      } catch {
        // Listener errors must never break queue continuation.
      }
    }
  }

  isBusy(): boolean {
    return this.activeOwner !== null;
  }

  currentOwner(): TransferDirection | null {
    return this.activeOwner;
  }

  onReleased(listener: ReleaseListener): () => void {
    this.listeners.push(listener);
    return () => {
      const index = this.listeners.indexOf(listener);
      if (index !== -1) {
        this.listeners.splice(index, 1);
      }
    };
  }
}
