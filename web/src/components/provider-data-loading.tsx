import logo from "@/assets/recyclarr.svg"
import hoppingLogo from "@/assets/recyclarr-loading.svg"

/**
 * Takes the place of a page's content while the server still loads its guides and templates, which
 * can take minutes on the first start: the Recyclarr logo hops above a text that says what the page
 * waits for. The logo stands still for users who prefer reduced motion. For waits of a few seconds,
 * use placeholder shapes (`Skeleton`) instead.
 */
export function ProviderDataLoading() {
  return (
    <div
      role="status"
      className="flex flex-col items-center gap-2 px-4 py-24 text-center"
    >
      <picture className="mb-4">
        <source media="(prefers-reduced-motion: reduce)" srcSet={logo} />
        {/* The still logo fills its file, so padding brings it to the hopping one's size */}
        <img
          src={hoppingLogo}
          alt=""
          className="h-32 w-36 object-contain object-bottom motion-reduce:px-6 motion-reduce:pt-9"
        />
      </picture>
      <p className="text-lg font-medium">Loading guides and templates</p>
      <p className="text-muted-foreground">
        The first start can take a few minutes.
      </p>
    </div>
  )
}
