// Wraps an async handler so rejected promises flow into the error middleware
// instead of becoming unhandled promise rejections. Use on every async
// controller method:
//
//   router.get('/', asyncHandler(controller.list));
export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}
