import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/session";
import LoginForm from "./login-form";

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-12">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon.svg" alt="" width={88} height={88} className="rounded-[22px]" />
      <h1 className="mt-4 text-2xl font-bold">お結び</h1>
      <LoginForm />
    </main>
  );
}
