// Typed access to the Go backend (Wails bindings) and the window runtime.
export * as Api from '../../wailsjs/go/main/App'
export type { store, settings, main } from '../../wailsjs/go/models'
export {
  WindowMinimise,
  WindowToggleMaximise,
  WindowIsMaximised,
  Quit,
  EventsOn,
} from '../../wailsjs/runtime/runtime'

export function errorText(err: unknown): string {
  if (err instanceof Error) return err.message
  return String(err)
}
