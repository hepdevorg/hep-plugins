// What the panel keeps in Claude Code's session. draft is the text that stood in the prompt when the panel opened.
declare module "claude-code" {
  interface PluginState { "{{plugin}}": { draft: string } }
}
