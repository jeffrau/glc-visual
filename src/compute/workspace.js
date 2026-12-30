// The native 8 GiB default wraps to zero on wasm32. A budget is a
// threshold for GLC's estimates, not a reservation of linear memory.
export const MiB=2**20;
export const defaultWorkspace=1024*MiB;
export const maxWorkspace=2**32-1; // wasm32 size_t, in bytes
export const maxWorkspaceMiB=Math.floor(maxWorkspace/MiB);
export const budgets=['max_support_workspace_bytes','max_local_workspace_bytes'];
