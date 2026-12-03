/** Outline stays on React dev by default so CONSOLE catches render warnings; set `OPEN_CANVAS_OUTLINE_REACT_DEV=0` to use production React (faster builds). */
export function outlineReactDev(): boolean {
  return process.env.OPEN_CANVAS_OUTLINE_REACT_DEV !== '0'
}