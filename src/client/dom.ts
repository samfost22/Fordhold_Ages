/** Writes texts into the elements marked `data-v` without building anything anew, so that a click never lands on a button that has just been replaced. */
export function put(box: HTMLElement, values: Readonly<Record<string, string>>): void {
  box.querySelectorAll<HTMLElement>('[data-v]').forEach(e => { const v = values[e.dataset['v']!] ?? ''; if (e.textContent !== v) e.textContent = v; });
}
/** Offers `text` as a file, which the browser puts into the downloads. */
export function download(name: string, text: string, type: string): void {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type })); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
}
