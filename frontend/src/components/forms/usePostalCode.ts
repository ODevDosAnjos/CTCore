import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { onlyDigits } from "@/components/fields/masks";

export type PostalAddress = { street: string; district: string; city: string; state: string };
export type PostalStatus = "idle" | "loading" | "found" | "miss";

const LIMIT_MS = 3000;

/**
 * Consulta o CEP ao completar os 8 dígitos (RN-MAT-25). Falha, CEP não achado ou mais de 3 s: `miss`, sem travar o formulário.
 * `onFound` recebe o endereço e os campos que a pessoa editou depois de a consulta começar (`edit(campo)` os registra),
 * para quem preenche não sobrescrever o que ela digitou.
 */
export function usePostalCode(cep: string, onFound: (address: PostalAddress, edited: ReadonlySet<string>) => void) {
  const [result, setResult] = useState<{ digits: string; status: "found" | "miss" }>();
  const edited = useRef(new Set<string>());
  const found = useRef(onFound);
  useEffect(() => {
    found.current = onFound;
  });
  const digits = onlyDigits(cep);
  // O CEP que já estava no campo ao abrir não é consultado: o endereço gravado não muda sozinho.
  const [opened, setOpened] = useState<string | null>(digits);
  if (opened !== null && digits !== opened) setOpened(null);
  const asked = digits.length === 8 && digits !== opened;
  // Sem resultado para estes 8 dígitos ainda: está consultando.
  const status: PostalStatus = !asked ? "idle" : result?.digits === digits ? result.status : "loading";

  useEffect(() => {
    if (!asked) return;
    let current = true;
    edited.current = new Set();
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), LIMIT_MS));
    void Promise.race([api<PostalAddress>(`/postal-codes/${digits}`).catch(() => null), timeout]).then((address) => {
      if (!current) return;
      if (!address) return setResult({ digits, status: "miss" });
      setResult({ digits, status: "found" });
      found.current(address, edited.current);
    });
    return () => {
      current = false;
    };
  }, [digits, asked]);

  return { status, edit: (field: string) => edited.current.add(field) };
}
