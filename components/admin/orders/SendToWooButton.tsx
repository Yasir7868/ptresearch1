"use client";

import { useTransition } from "react";
import { Upload } from "lucide-react";
import { sendOrdersToWoo } from "@/app/admin/(panel)/site-orders/actions";
import { Button } from "@/components/ui/button";
import { useToast } from "../Toaster";

/** Sends the paid storefront orders WooCommerce does not have yet. */
export function SendToWooButton({ waiting }: { waiting: number }) {
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  return (
    <Button
      type="button"
      className="h-9 px-3"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await sendOrdersToWoo();
          if (result.status === "success") toast({ title: result.message, tone: "success" });
          else if (result.status === "error")
            toast({ title: "Not all orders were sent", description: result.message, tone: "error" });
        })
      }
    >
      <Upload aria-hidden="true" />
      {pending
        ? "Sending…"
        : `Send ${waiting} paid ${waiting === 1 ? "order" : "orders"} to WooCommerce`}
    </Button>
  );
}
