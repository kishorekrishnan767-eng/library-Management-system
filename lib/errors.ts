/** A rule violation whose message is safe to show to the librarian. */
export class LibraryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LibraryError";
  }
}

export function errorMessage(error: unknown, fallback = "The request could not be completed. Please try again."): string {
  if (error instanceof LibraryError) return error.message;
  console.error(error);
  return fallback;
}
