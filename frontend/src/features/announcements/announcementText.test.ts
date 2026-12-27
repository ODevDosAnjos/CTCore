import { plainAnnouncement } from "./announcementText";

// O mesmo caso de AnnouncementTextTest.plain, no servidor.
it("RN-COM-05: a forma simples não tem os sinais, mantém as quebras e mostra o endereço do link", () => {
  expect(plainAnnouncement("**Atenção** <b> & mais\n- item 1\n- item 2\nVeja [o site](https://exemplo.test/a?b=1&c=2).")).toBe(
    "Atenção <b> & mais\n- item 1\n- item 2\nVeja o site (https://exemplo.test/a?b=1&c=2).",
  );
});
