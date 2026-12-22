<script lang="ts">
  import { onMount, type Snippet } from 'svelte';

  let { title, onclose, children }: { title: string; onclose: () => void; children: Snippet } = $props();
  const titleId = $props.id();
  let dialog: HTMLDialogElement;
  let pressedBackdrop = false;

  onMount(() => {
    const sheet = dialog;
    const previousFocus = document.activeElement;
    sheet.showModal();

    return () => {
      if (!sheet.open) return;
      sheet.close();

      // The dialog may already be detached when the parent unmounts it.
      if (document.activeElement === document.body && previousFocus?.isConnected &&
          (previousFocus instanceof HTMLElement || previousFocus instanceof SVGElement)) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  });

  function isBackdrop(event: MouseEvent) {
    if (event.target !== dialog) return false;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    return event.clientX < left || event.clientX >= right ||
      event.clientY < top || event.clientY >= bottom;
  }

  function handleClick(event: MouseEvent) {
    const dismiss = pressedBackdrop && isBackdrop(event);
    pressedBackdrop = false;
    if (dismiss) dialog.close();
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions (Backdrop dismissal has keyboard equivalents in Escape and Done.) -->
<dialog
  bind:this={dialog}
  data-editor-sheet
  aria-labelledby={titleId}
  onpointerdown={(event) => { pressedBackdrop = isBackdrop(event); }}
  onpointercancel={() => { pressedBackdrop = false; }}
  onclick={handleClick}
  {onclose}
>
  <header>
    <h2 id={titleId}>{title}</h2>
    <!-- svelte-ignore a11y_autofocus (The modal starts on Done to keep the virtual keyboard closed.) -->
    <button type="button" autofocus onclick={() => dialog.close()}>Done</button>
  </header>
  <div class="content">
    {@render children()}
  </div>
</dialog>

<style>
  :global(html:has(dialog[data-editor-sheet][open])),
  :global(body:has(dialog[data-editor-sheet][open])) {
    overflow: hidden;
    overscroll-behavior: none;
  }

  dialog {
    position: fixed;
    inset: auto 0 0;
    width: 100%;
    max-width: 42rem;
    max-height: 85vh;
    max-height: 85dvh;
    margin: 0 auto;
    padding: 0;
    overflow: hidden;
    border: 1px solid var(--control-line);
    border-bottom: 0;
    border-radius: 12px 12px 0 0;
    background: var(--panel);
    color: var(--ink);
  }

  dialog[open] {
    display: flex;
    flex-direction: column;
  }

  dialog::backdrop {
    background: rgb(23 55 70 / 45%);
  }

  header {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 8px max(16px, env(safe-area-inset-right)) 8px max(16px, env(safe-area-inset-left));
    border-bottom: 1px solid var(--line);
  }

  h2 {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: 18px;
    font-weight: 650;
    line-height: 1.3;
  }

  button {
    flex: none;
    min-height: 44px;
  }

  .content {
    min-height: 0;
    padding: 16px max(16px, env(safe-area-inset-right)) calc(16px + env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left));
    overflow: auto;
    overscroll-behavior: contain;
  }
</style>
