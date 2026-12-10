/** Every resize slot and every waiting place is taken (D120): HTTP 503 with
 *  `Retry-After`, as D81 sheds storage reads. */
export class MediaImageBusyError extends Error {
  static readonly RetryAfterSeconds = 1;

  constructor() {
    super("the server is resizing as many images as it can; try again shortly");
    this.name = "MediaImageBusyError";
  }
}
