import { Button } from "@/components/shared";
export const metadata = {
  title: "Page not found | GrihaSutra",
  description: "Return to GrihaSutra or explore PG management features.",
};
export default function Missing() {
  return (
    <section className="wrap section">
      <h1>404 — Page not found</h1>
      <p>This address may have changed. Try one of these pages.</p>
      <div className="buttons">
        <Button id="home" />
        <Button id="more" outline />
      </div>
    </section>
  );
}
