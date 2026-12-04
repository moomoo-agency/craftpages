/** A few pages by path for a message ("a.html, b/index.html and 3 more"). */
export function listPages(paths: string[], max = 3): string {
  const shown = paths.slice(0, max).join(', ')
  return paths.length > max ? `${shown} … (+${paths.length - max})` : shown
}
