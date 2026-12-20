/**
 * Short names for routes: the path they all start with is left out.
 * @param routes - the routes, as declared, whatever their order and their repeats
 * @returns the short name of a route; the route itself when it does not start as the others
 */
export function routeNames(
  routes: readonly string[],
): (route: string) => string {
  const start = new Set(routes).size < 2 ? '' : commonStart(routes);
  return (route) =>
    start !== '' && route.startsWith(start) ? route.slice(start.length) : route;
}

/**
 * The path segments every route starts with.
 * @param routes - the routes, at least one
 * @returns them, up to and with the last slash
 */
function commonStart(routes: readonly string[]): string {
  let start = routes[0] ?? '';
  for (const route of routes) {
    while (!route.startsWith(start)) start = start.slice(0, -1);
  }
  return start.slice(0, start.lastIndexOf('/') + 1);
}
