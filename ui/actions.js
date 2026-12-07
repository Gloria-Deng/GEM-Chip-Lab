import { Bench } from './bench.js';
import { Sandbox } from './sandbox.js';
import { session } from './session.js';

// 实验台会在每次操作后重绘，事件由始终存在的页面容器接收。
export function bindActions(container, study) {
  const actions = {
    'study-hint': study.hint,
    'study-submit': study.submit,
    'study-backup': study.backup,
    'study-solution': study.solution,
    'study-restore': el => study.restore(el.files[0]),
    'bench-choose': el => Bench.choose(Number(el.dataset.arg)),
    'bench-operand': el => Bench.operand(Number(el.dataset.arg)),
    'bench-tryRow': el => Bench.tryRow(Number(el.dataset.arg)),
    'bench-wave': el => Bench.wave(Number(el.dataset.arg), el.value),
    'bench-edit': el => Bench.edit(el.value),
    'bench-changeCase': el => Bench.changeCase(el.value),
    'bench-editorKey': (el, event) => Bench.editorKey(event),
    'bench-step': () => Bench.execute(false),
    'bench-run': () => Bench.execute(true),
    'bench-restart': Bench.restart,
    'bench-resetCode': Bench.resetCode,
    'number': el => session.saveDraftOnly({ number: el.value }),
    'patch': el => session.setLabDraft(JSON.parse(el.dataset.arg)),
    'sandbox-setTab': el => Sandbox.setTab(el.dataset.arg),
    'sandbox-loadCircuit': el => Sandbox.loadCircuit(el.dataset.arg),
    'sandbox-loadRv': el => Sandbox.loadRv(el.dataset.arg),
    'sandbox-setIO': el => Sandbox.setIO(el.dataset.arg, el.value),
    'sandbox-setInit-register': el => Sandbox.setInit('reg', el.dataset.arg, el.value),
    'sandbox-setInit-memory': el => Sandbox.setInit('mem', el.dataset.arg, el.value),
    'sandbox-editorKey': (el, event) => Sandbox.editorKey(event),
    'sandbox-editCode': el => Sandbox.editCode(el.value),
    'sandbox-exec': el => Sandbox.exec(el.dataset.arg === 'true'),
    'sandbox-resetRv': Sandbox.resetRv,
    'sandbox-pipeStep': el => Sandbox.pipeStep(Number(el.dataset.arg)),
    'sandbox-toggleCompare': Sandbox.toggleCompare,
    'sandbox-toggleFwd': Sandbox.toggleFwd,
  };
  for (const type of ['click', 'change', 'input', 'keydown']) {
    container.addEventListener(type, event => {
      const control = event.target.closest('[data-' + type + ']');
      if (control) actions[control.dataset[type]](control, event);
    });
  }
}
