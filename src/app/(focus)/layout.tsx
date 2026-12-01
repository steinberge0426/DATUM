/** Focus layout: no app navigation. Used by workout mode. */
export default function FocusLayout({ children }: LayoutProps<"/">) {
  return (
    <main id="main" className="min-h-dvh bg-app text-ink">
      {children}
    </main>
  );
}
