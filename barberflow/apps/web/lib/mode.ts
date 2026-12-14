/**
 * Product mode. BARBERFLOW is developed as a tool for a single barber ("solo"): one cabinet, no
 * staff, branches or roles in the interface. The team (barbershop) code stays in the codebase and
 * API; set NEXT_PUBLIC_TEAM_MODE=true at build time to show it again.
 */
export const TEAM_MODE = process.env.NEXT_PUBLIC_TEAM_MODE === 'true';
