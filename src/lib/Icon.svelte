<script lang="ts">
  let { name, size = 18 }: { name: keyof typeof paths; size?: number } = $props();
  const paths = {
    commute: 'M5 16H3v-5l3-6h12l3 6v5h-2 M7 16h10 M3 11h18 M6 16v3 M18 16v3 M7 13h.01 M17 13h.01',
    schedule: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z M12 6v6l4 2',
    calendar: 'M5 4h14v16H5Z M5 9h14 M8 2v5 M16 2v5 M8 13h3 M8 17h8',
    weather: 'M8 3v2 M3 8h2 M4 4l2 2 M8 12a4 4 0 1 1 4-4 M8 20a5 5 0 0 1-1-10 6 6 0 0 1 11 3 4 4 0 0 1 0 8H8',
    frame: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M7 7h10v10H7Z',
    layout: 'M3 3h7v7H3Z M14 3h7v7h-7Z M3 14h7v7H3Z M14 14h7v7h-7Z',
    clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z M12 6v6l4 2',
    photos: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M8 8h.01 M3 16l6-6 5 5 3-3 4 4',
    note: 'M14 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V10Z M14 3v7h7 M7 14h10 M7 17h7',
    countdown: 'M8 2h8 M12 2v3 M20 14a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z M12 10v4l2 2 M19 5l2 2',
    events: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z M4 9h16 M8 3v4 M16 3v4 M8 13h3 M8 17h8',
    share: 'M14 19v-2a3 3 0 0 0-3-3H5a3 3 0 0 0-3 3v2 M11 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z M22 19v-2a3 3 0 0 0-3-3h-2 M16 5a3 3 0 0 1 0 6',
    displays: 'M4 3h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z M12 17v4 M8 21h8',
    integrations: 'M8 3v4 M16 3v4 M6 7h12v4a6 6 0 0 1-12 0Z M12 17v4',
    plus: 'M12 5v14 M5 12h14',
    minus: 'M5 12h14',
    crop: 'M6 2v14a2 2 0 0 0 2 2h14 M2 6h14a2 2 0 0 1 2 2v14',
    check: 'm5 12 4 4 10-10',
    search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5',
    save: 'M5 3h12l4 4v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M7 3v6h10V3 M7 21v-8h10v8',
    publish: 'M12 16V3 M7 8l5-5 5 5 M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
    style: 'M4 7h16 M4 17h16 M8 4v6 M16 14v6',
    pointer: 'm5 3 14 9-7 1-3 7Z',
    trash: 'M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7',
  };
</script>
<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d={paths[name]} /></svg>
<style>svg { flex:none; vertical-align:middle; }</style>
