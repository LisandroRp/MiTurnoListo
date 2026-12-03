"use client";

import { useState } from "react";

import { TextField } from "@/components/ui/TextField";
import { EmailConfirmationResendButton } from "@/features/auth/components/EmailConfirmationResendButton";

export function ConfirmEmailForm() {
  const [email, setEmail] = useState("");
  const [validEmail, setValidEmail] = useState("");

  return (
    <div className="grid gap-4">
      <TextField
        label="Email"
        name="confirmation-email"
        type="email"
        autoComplete="email"
        value={email}
        required
        onChange={(event) => {
          setEmail(event.target.value);
          setValidEmail(event.target.validity.valid ? event.target.value : "");
        }}
      />
      <EmailConfirmationResendButton email={validEmail} />
    </div>
  );
}
