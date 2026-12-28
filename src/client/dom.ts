/** Writes texts into the elements marked `data-v` without building anything anew, so that a click never lands on a button that has just been replaced. */
export function put(box: HTMLElement, values: Readonly<Record<string, string>>): void {
  box.querySelectorAll<HTMLElement>('[data-v]').forEach(e => { const v = values[e.dataset['v']!] ?? ''; if (e.textContent !== v) e.textContent = v; });
}
