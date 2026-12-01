import { Brand } from "../../components/ui";
import { AuthForm } from "../../components/auth-form";
export const metadata = { title: "Sign in" };
export default async function Auth({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const q = await searchParams;
  return (
    <main id="main" className="auth-layout">
      <div className="auth-aside">
        {/* Client courtyard photograph */}
        <img
          className="auth-photo"
          src="/images/courtyard.png"
          alt="The Legacy Heights courtyard"
        />
        <Brand sub="Student accommodation" />
        <div>
          <h2>
            Your room, your rent,{" "}
            <span className="accent-serif">your lease.</span>
          </h2>
          <p>
            Applications, payments, agreements and repairs — all in one place,
            from your phone or laptop.
          </p>
        </div>
      </div>
      <div className="auth-main">
        <AuthForm
          initialMode={q.mode === "register" ? "register" : "login"}
          next={q.next}
        />
      </div>
    </main>
  );
}
