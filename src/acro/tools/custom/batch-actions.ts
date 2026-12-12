/**
 * Batch actions (tools/batch/actions.ts), registered here like every
 * custom tool but loaded when it's first opened: its editor, runner and
 * steps stay out of the app's start.
 */
import type { CustomTool, MountedTool } from '../custom';
import { el } from '../dom';

const tool: CustomTool = {
  id: 'pdf-workflow',
  startsEmpty: true,
  mount(host) {
    // (the left panel's content arrives with the module: until then, a
    // line saying so; display: contents leaves its layout to the tool's)
    const box = el('div', { style: 'display: contents' }, el('p', { class: 'tp-hint' }, 'Loading…'));
    let real: MountedTool | null = null;
    let disposed = false;
    const ready = import('../batch/actions').then(({ mountBatch }) => {
      if (disposed) return;
      real = mountBatch(host);
      box.replaceChildren(real.el);
    });
    ready.catch((err) => {
      console.error(err);
      if (!disposed) host.error('Batch actions couldn’t be opened.');
    });
    return {
      el: box,
      dispose: () => {
        disposed = true;
        real?.dispose();
      },
      canClose: () => real?.canClose?.() ?? Promise.resolve(true),
    };
  },
};

export default tool;
