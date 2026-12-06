// Time in the background for work under way, such as Bite's answer coming (ADR 0197): iOS gives
// an app about 30 seconds once it goes to the background, where it would otherwise be suspended
// within seconds and its connections broken. Android keeps them a while without asking, and a
// build without the native module goes on as before.
import { requireOptionalNativeModule, type NativeModule } from 'expo';

declare class BackgroundTimeModule extends NativeModule {
  /** The hold's key, or 0 when iOS gives no time. */
  begin(name: string): Promise<number>;
  end(key: number): Promise<void>;
}

const NativeBackgroundTime = requireOptionalNativeModule<BackgroundTimeModule>('BackgroundTime');

/**
 * Holds time in the background for the work `name` until the function it gives is called, once
 * the work ended. A hold whose time ran out ends without it.
 */
export function holdInBackground(name: string): () => void {
  const native = NativeBackgroundTime;
  if (!native) return () => {};
  const key = native.begin(name).catch(() => 0);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    void key.then((held) => (held ? native.end(held) : undefined)).catch(() => {});
  };
}
