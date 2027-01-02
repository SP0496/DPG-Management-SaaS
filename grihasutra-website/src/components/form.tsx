"use client";
import { useState, useRef } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { motion, useReducedMotion } from "framer-motion";
import { LoaderCircle } from "lucide-react";
import { schemas, topics, type Result } from "@/config/forms";
const labels = {
  name: "Full name",
  business: "Business / property name",
  email: "Email address",
  phone: "Phone number",
  city: "City",
  properties: "Number of properties",
  beds: "Approximate number of beds",
  topic: "Enquiry type",
  message: "Message",
  requirements: "Additional requirements (optional)",
};
export default function Form({ demo }: { demo: boolean }) {
  const kind = demo ? "request-demo" : "contact";
  const { register, handleSubmit, getFieldState, formState } = useForm({
    resolver: zodResolver(schemas[kind]),
  });
  const { isSubmitting } = formState;
  const [status, set] = useState<Result>();
  const lock = useRef(false);
  const reduced = useReducedMotion();
  const submit = (event: React.FormEvent<HTMLFormElement>) =>
    handleSubmit(async (values) => {
      if (lock.current) return;
      lock.current = true;
      set(undefined);
      try {
        const res = await fetch("/api/" + kind, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(values),
          signal: AbortSignal.timeout(12000),
        });
        const result: Result = await res.json();
        if (res.ok && result.ok) set(result);
        else
          set({
            ok: false,
            message:
              (!result.ok && result.message) ||
              "Unable to confirm delivery. Please retry.",
          });
      } catch {
        set({
          ok: false,
          message:
            "We couldn’t confirm delivery. Check your connection and try again.",
        });
      } finally {
        lock.current = false;
      }
    })(event);
  return (
    <div className="panel">
      <div role="status">
        {status?.ok && (
          <>
            <h2>Request received</h2>
            <p>
              Thank you. The team has received your{" "}
              {demo ? "demo request" : "enquiry"}.
            </p>
          </>
        )}
      </div>
      {!status?.ok && (
        <form noValidate onSubmit={submit}>
          <input
            className="trap"
            aria-hidden="true"
            autoComplete="off"
            tabIndex={-1}
            {...register("website")}
          />
          {(Object.keys(labels) as (keyof typeof labels)[])
            .filter((k) => k in schemas[kind].shape)
            .map((k) => {
              const long = k === "message" || k === "requirements",
                numeric = k === "properties" || k === "beds";
              const error = getFieldState(k, formState).error;
              const props = {
                ...register(k),
                id: k,
                required: k !== "requirements",
                "aria-invalid": !!error,
                "aria-describedby": error ? k + "-error" : undefined,
              };
              return (
                <div
                  key={k}
                  className={
                    long || k === "topic" || (demo && k === "city")
                      ? "wide"
                      : ""
                  }
                >
                  <label htmlFor={k}>{labels[k]}</label>
                  {long ? (
                    <textarea {...props} maxLength={2000} rows={4} />
                  ) : k === "topic" ? (
                    <select {...props}>
                      <option value="">Choose a topic</option>
                      {topics.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      {...props}
                      type={
                        k === "phone" ? "tel" : k === "email" ? "email" : "text"
                      }
                      inputMode={numeric ? "numeric" : undefined}
                      autoComplete={
                        (
                          {
                            name: "name",
                            business: "organization",
                            email: "email",
                            city: "address-level2",
                            phone: "tel",
                          } as Record<string, string>
                        )[k]
                      }
                      placeholder={
                        k === "phone" ? "+91 or 10 digits" : undefined
                      }
                      maxLength={
                        numeric
                          ? 7
                          : k === "phone"
                            ? 22
                            : k === "email"
                              ? 254
                              : 100
                      }
                    />
                  )}
                  {error && (
                    <small role="alert" id={k + "-error"}>
                      {error.message}
                    </small>
                  )}
                </div>
              );
            })}
          <small className="wide">
            Read our <Link href="/privacy-policy">Privacy Policy</Link> before
            sending.
          </small>
          {status && (
            <div className="wide" role="alert">
              {status.message}
            </div>
          )}
          <motion.button
            whileTap={reduced ? undefined : { scale: 0.98 }}
            disabled={isSubmitting}
            className="wide btn"
            type="submit"
          >
            {isSubmitting ? (
              <>
                <LoaderCircle className="motion-safe:animate-spin" />
                Sending…
              </>
            ) : status ? (
              "Try again"
            ) : demo ? (
              "Request a Demo"
            ) : (
              "Send enquiry"
            )}
          </motion.button>
        </form>
      )}
    </div>
  );
}
