<script lang="ts">
  import { onMount, type Snippet } from 'svelte';

  let { title, applyLabel, onapply, onclose, busy = false, disabled = false,
    tools, children, footer }: {
    title: string; applyLabel: string; onapply: () => void; onclose: () => void;
    busy?: boolean; disabled?: boolean; tools?: Snippet; children: Snippet; footer: Snippet;
  } = $props();
  const titleId = $props.id();
  let dialog: HTMLDialogElement;

  onMount(() => {
    const el = dialog;
    el.showModal();
    return () => el.close();
  });
</script>

<dialog data-photo-dialog bind:this={dialog} aria-labelledby={titleId} {onclose}
  oncancel={event => { if (busy) event.preventDefault(); }}>
  <header>
    <!-- svelte-ignore a11y_autofocus (Focus the dialog title without opening the keyboard or selecting Upload.) -->
    <h2 id={titleId} tabindex="-1" autofocus>{title}</h2>
    {@render tools?.()}
  </header>
  {@render children()}
  <footer>
    <div>{@render footer()}</div>
    <button type="button" disabled={busy} onclick={() => dialog.close()}>Cancel</button>
    <button type="button" class="primary" disabled={busy || disabled}
      onclick={() => { onapply(); dialog.close(); }}>{applyLabel}</button>
  </footer>
</dialog>

<style>
  :global(html:has(dialog[data-photo-dialog][open])), :global(body:has(dialog[data-photo-dialog][open])) {
    overflow: hidden;
    overscroll-behavior: none;
  }
  dialog {
    --pad: clamp(16px, 3vw, 24px);
    width: min(880px, 96vw);
    max-width: none;
    max-height: 92vh;
    max-height: 92dvh;
    margin: auto;
    padding: 0;
    border: 0;
    border-radius: 12px;
    background: var(--panel);
    color: var(--ink);
    overflow: hidden;
  }
  dialog[open] { display: flex; flex-direction: column; }
  dialog::backdrop { background: rgb(16 45 59 / 56%); }
  header, footer { flex: none; display: flex; align-items: center; gap: 10px; padding: 16px var(--pad); }
  header { justify-content: space-between; }
  h2 { font-size: 21px; font-weight: 650; letter-spacing: -.025em; margin: 0; }
  footer { border-top: 1px solid var(--line); }
  footer > div { margin-right: auto; font-size: 13px; font-weight: 600; }
  button { min-height: 44px; }
  @media (max-width: 600px) {
    dialog { width: 100%; max-height: 100vh; max-height: 100dvh; border-radius: 12px 12px 0 0; margin-bottom: 0; }
    header, footer { padding-block: 12px; gap: 8px; }
    footer { padding-bottom: calc(12px + env(safe-area-inset-bottom)); flex-wrap: wrap; }
    h2 { font-size: 18px; }
    button { padding-inline: 10px; }
  }
  @media (max-height: 500px) {
    header, footer { padding-block: 6px; }
    dialog { max-height: 100dvh; }
  }
</style>
