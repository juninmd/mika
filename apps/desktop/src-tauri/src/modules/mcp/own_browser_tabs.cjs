// Chrome only keeps the cookies that end with the session when it reopens the last tabs. They come
// back with the login; the tabs themselves would pile up on every launch, so they close here.
const seen = new WeakSet()

exports.default = async ({ page }) => {
  const context = page.context()
  if (seen.has(context)) return
  seen.add(context)
  const restored = context.pages().filter((other) => other !== page)
  await Promise.all(restored.map((other) => other.close()))
}
