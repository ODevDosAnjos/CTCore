import { readFileSync } from "node:fs";
import { join } from "node:path";
import i18n from "@/i18n";
import { classNameText, holidaysOn, hourText, scheduleText } from "./classText";

const t = i18n.t.bind(i18n);
const slot = (weekday: number, startsAt: string, endsAt: string) => ({ weekday, startsAt, endsAt });

describe("classText (RF-TUR-01, CA4)", () => {
  it("horas sem zero à esquerda e sem :00", () => {
    expect(["19:30", "21:00", "07:00", "08:30", "10:00"].map(hourText)).toEqual(["19h30", "21h", "7h", "8h30", "10h"]);
  });

  it("agrupa os dias de mesmo horário", () => {
    expect(scheduleText(t, [slot(5, "19:30", "21:00"), slot(1, "19:30", "21:00"), slot(3, "19:30", "21:00")])).toBe("Seg, Qua e Sex · 19h30–21h");
    expect(scheduleText(t, [slot(2, "07:00", "08:30"), slot(4, "07:00", "08:30"), slot(5, "07:00", "08:30")])).toBe("Ter, Qui e Sex · 7h–8h30");
    expect(scheduleText(t, [slot(2, "17:00", "18:00"), slot(4, "17:00", "18:00")])).toBe("Ter e Qui · 17h–18h");
    expect(scheduleText(t, [slot(6, "10:00", "11:30")])).toBe("Sáb · 10h–11h30");
  });

  it("horários diferentes viram um trecho por horário, separados por ' · '", () => {
    expect(scheduleText(t, [slot(1, "19:00", "20:00"), slot(3, "20:00", "21:00"), slot(5, "19:00", "20:00")])).toBe("Seg e Sex · 19h–20h · Qua · 20h–21h");
  });

  it("mesmo início com término diferente: um trecho por horário, um grupo só no nome", () => {
    const schedule = [slot(1, "19:00", "20:00"), slot(5, "19:00", "20:30")];
    expect(scheduleText(t, schedule)).toBe("Seg · 19h–20h · Sex · 19h–20h30");
    expect(classNameText(t, { modality: "Judô", ageRange: null, style: null, level: null, schedule })).toBe("Judô · Seg e Sex 19h");
  });

  it("sem horário mostra o traço", () => {
    expect(scheduleText(t, [])).toBe("—");
  });
});

describe("nome gerado da turma (RN-TUR-01, issue 656)", () => {
  it("faixa, estilo e nível opcionais, dias agrupados pela hora de início", () => {
    expect(classNameText(t, { modality: "Jiu-Jitsu", ageRange: "Adulto", style: "No-Gi", level: null, schedule: [slot(3, "19:00", "20:30"), slot(1, "19:00", "20:30")] })).toBe(
      "Jiu-Jitsu · Adulto · No-Gi · Seg e Qua 19h",
    );
    expect(classNameText(t, { modality: "Judô", ageRange: null, style: null, level: null, schedule: [slot(6, "09:30", "10:30"), slot(3, "17:00", "18:00")] })).toBe("Judô · Qua 17h, Sáb 9h30");
    expect(classNameText(t, { modality: "Judô", ageRange: null, style: null, level: null, schedule: [slot(1, "19:00", "20:00"), slot(3, "19:00", "20:00"), slot(5, "19:00", "20:00")] })).toBe(
      "Judô · Seg, Qua e Sex 19h",
    );
  });

  // Os mesmos casos de ClassNameTest, no servidor.
  const shared = JSON.parse(readFileSync(join(process.cwd(), "../backend/src/test/resources/class-names.json"), "utf8")) as (Parameters<typeof classNameText>[1] & {
    about: string;
    name: string;
  })[];
  it.each(shared)("mesmo texto do servidor: $about", (c) => {
    expect(classNameText(t, c)).toBe(c.name);
  });

  it("feriados só nos dias da turma", () => {
    const holidays = [{ code: "TIRADENTES", date: "2027-04-21" }, { code: "LABOUR_DAY", date: "2027-05-01" }];
    expect(holidaysOn(holidays, [3]).map((h) => h.code)).toEqual(["TIRADENTES"]);
    expect(holidaysOn(holidays, [6, 7]).map((h) => h.code)).toEqual(["LABOUR_DAY"]);
    expect(holidaysOn(holidays, [1, 2])).toEqual([]);
  });
});
