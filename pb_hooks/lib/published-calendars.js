function widgets(layout) {
  const entries = [];
  const boardWidgetIds = new Set();
  for (const board of layout.boards || []) {
    const preset = board.face === 'calendar'
      ? (board.id === 'calendar' ? layout.presets?.calendar?.calendar : board.preset?.calendar)
      : undefined;
    for (const widget of board.widgets) {
      if (widget.type !== 'calendar') continue;
      entries.push({id: widget.id, settings: preset ?? widget.settings});
      boardWidgetIds.add(widget.id);
    }
  }
  // Modern layouts mirror the first board in the legacy top-level grid.
  for (const widget of layout.widgets || []) {
    if (widget.type === 'calendar' && !boardWidgetIds.has(widget.id)) {
      entries.push({id: widget.id, settings: widget.settings});
    }
  }
  return entries;
}

module.exports = {widgets};
