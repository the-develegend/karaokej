/** Last tile index (0-based) on the same grid row as `albumIndex`. */
export function albumRowEndIndex(
  albumIndex: number,
  columnCount: number,
  itemCount: number,
): number {
  const safeColumns = Math.max(1, columnCount);
  const row = Math.floor(albumIndex / safeColumns);
  return Math.min((row + 1) * safeColumns - 1, Math.max(0, itemCount - 1));
}

export function shouldRenderAlbumExpansionAfter(
  renderIndex: number,
  expandedAlbumIndex: number | null,
  columnCount: number,
  itemCount: number,
): boolean {
  if (expandedAlbumIndex === null || itemCount === 0) {
    return false;
  }
  const rowEnd = albumRowEndIndex(expandedAlbumIndex, columnCount, itemCount);
  return renderIndex === rowEnd;
}