export function visiblePage(container: HTMLElement | null): number | undefined {
  if (!container) return;
  const pages = container.querySelectorAll<HTMLElement>(
    ".reader-page-card[data-page]",
  );
  if (!pages.length) return;
  if (
    container.scrollTop > 0 &&
    container.scrollTop + container.clientHeight >= container.scrollHeight - 2
  )
    return Number(pages[pages.length - 1].dataset.page);
  const rect = container.getBoundingClientRect();
  const position = rect.top + Math.min(container.clientHeight * 0.25, 160);
  let low = 0,
    high = pages.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (pages[middle].getBoundingClientRect().bottom < position)
      low = middle + 1;
    else high = middle;
  }
  return Number(pages[low].dataset.page);
}
export function scrollToPage(container: HTMLElement | null, page: number) {
  if (!container) return;
  const target = container.querySelector<HTMLElement>(
    `.reader-page-card[data-page="${page}"]`,
  );
  if (!target) return;
  const padding = parseFloat(getComputedStyle(container).paddingTop) || 0;
  container.scrollTo({
    top:
      container.scrollTop +
      target.getBoundingClientRect().top -
      container.getBoundingClientRect().top -
      padding,
    behavior: "instant",
  });
}
/** Scroll only the designated container, without scrolling its parents. */
export function scrollWithin(
  container: HTMLElement | null,
  target: Element | null | undefined,
) {
  if (!container || !target) return;
  const bounds = container.getBoundingClientRect(),
    rect = target.getBoundingClientRect();
  const top =
    rect.top < bounds.top
      ? rect.top - bounds.top
      : rect.bottom > bounds.bottom
        ? rect.bottom - bounds.bottom
        : 0;
  if (top) container.scrollBy({ top, behavior: "smooth" });
}
