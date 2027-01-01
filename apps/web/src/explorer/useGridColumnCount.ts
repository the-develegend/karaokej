import { RefObject, useEffect, useState } from 'react';

function measureGridColumns(element: HTMLElement): number {
  const style = getComputedStyle(element);
  const tracks = style.gridTemplateColumns.trim();
  if (!tracks || tracks === 'none') {
    return 1;
  }
  const count = tracks.split(/\s+/).filter(Boolean).length;
  return Math.max(1, count);
}

export function useGridColumnCount(gridRef: RefObject<HTMLElement | null>): number {
  const [columnCount, setColumnCount] = useState(1);

  useEffect(() => {
    const element = gridRef.current;
    if (!element) {
      return;
    }

    const update = () => {
      setColumnCount(measureGridColumns(element));
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [gridRef]);

  return columnCount;
}