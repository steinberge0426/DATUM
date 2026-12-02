/**
 * Coach console. The wrapper's `data-admin` lets globals.css raise the dense desktop controls to
 * 44 px on phones without touching each admin component (QA V-14).
 */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return <div data-admin>{children}</div>;
}
