<script lang="ts">
  import type {Widget} from './layout';
  let {settings=$bindable()}:{settings:Widget['settings']}=$props();
</script>
<fieldset><legend>Shared clock</legend>
  <label>Timezone<input aria-label="Shared timezone" placeholder="Frame local time" maxlength="80" bind:value={settings.timezone}/></label>
  <p class="hint">One timezone for every view. Leave blank to use the frame's local time, or enter a zone such as America/New_York. Preview uses this browser's local time when blank.</p>
  <label>Time format<select aria-label="Shared time format" bind:value={settings.format}><option value="12">12 hour</option><option value="24">24 hour</option></select></label>
</fieldset>
<style>
  fieldset { min-width:0;border:0;padding:0;margin:24px 0; }
  legend { font-size:14px;font-weight:650; }
  label { display:grid;gap:8px;font-size:12px;margin:16px 0; }
  input,select { width:100%;min-width:0; }
  .hint { font-size:12px;color:var(--muted);line-height:1.6; }
</style>
