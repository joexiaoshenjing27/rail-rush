export class ObjectPool<T> {
  private free: T[] = [];
  private active = new Set<T>();
  private factory: () => T;
  private onAcquire?: (item: T) => void;
  private onRelease?: (item: T) => void;

  constructor(
    factory: () => T,
    onAcquire?: (item: T) => void,
    onRelease?: (item: T) => void
  ) {
    this.factory = factory;
    this.onAcquire = onAcquire;
    this.onRelease = onRelease;
  }

  acquire(): T {
    const item = this.free.length > 0 ? this.free.pop()! : this.factory();
    this.active.add(item);
    this.onAcquire?.(item);
    return item;
  }

  release(item: T): void {
    if (!this.active.delete(item)) return;
    this.onRelease?.(item);
    this.free.push(item);
  }

  releaseAll(): void {
    for (const item of Array.from(this.active)) {
      this.release(item);
    }
  }
}
