/**
 * Placeholder until Task 7: no replay and no recording.
 * Task 7 replaces this module with the real implementation.
 */
export function replayCall<T>(_path: string): Promise<T> | undefined {
  return undefined;
}
export function isRecording(): boolean {
  return false;
}
export function record(_path: string, _data: unknown): void {}
export function isReplay(): boolean {
  return false;
}
