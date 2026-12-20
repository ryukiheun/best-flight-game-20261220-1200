// Keyboard and mouse flight controls. The game reads plain state from here;
// one-shot actions (drop, camera, pause) arrive through a small queue.

export function createInput(canvas) {
  const keys = new Set();
  const pressed = [];
  const mouse = { x: 0, y: 0, active: false, down: false };

  function onKeyDown(event) {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if ([" ", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
      event.preventDefault();
    }
    if (!keys.has(key)) pressed.push(key);
    keys.add(key);
  }

  function onKeyUp(event) {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    keys.delete(key);
  }

  function onMouseMove(event) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    mouse.active = true;
  }

  function onMouseDown(event) {
    mouse.down = true;
    pressed.push("click");
    onMouseMove(event);
  }

  function onMouseUp() {
    mouse.down = false;
  }

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  canvas.addEventListener("mousemove", onMouseMove);
  canvas.addEventListener("mousedown", onMouseDown);
  window.addEventListener("mouseup", onMouseUp);

  return {
    mouse,
    held(...names) {
      return names.some((name) => keys.has(name));
    },
    takePressed() {
      return pressed.splice(0, pressed.length);
    },
    clear() {
      keys.clear();
      pressed.length = 0;
    },
  };
}
