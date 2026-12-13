export const heroContent = [
    {
        sitename: "Home",
        imgUrl: "/img/hero_home.jpg",
        imgAlt: "",
        textBoxBg: false,
        softOnMobile: true, // heller Verlauf hinter dem Text auf Mobil (Lesbarkeit)
        headline: "Shopware- & Fullstack-Entwickler mit Designhintergrund",
        headSubline: "Vom Shopware-Plugin bis zur kompletten Web-Plattform – entwickelt wie ein eigenes Produkt, durchdacht, gestaltet, getestet und dokumentiert.",
        listHeadline: "Womit ich arbeite:",
        list: [
            "- Shopware 6: Plugins, Apps & Storefront-Themes",
            "- Frontend mit JavaScript, React & Next.js",
            "- PHP/Symfony, REST-APIs, Git & Docker"
        ],
        textbox: "Über 15 Jahre Erfahrung aus Agentur und E-Commerce – als Entwickler, der dank seines Mediengestalter-Hintergrunds auch Design und UX mitdenkt. Werfen Sie einen Blick auf meine Arbeiten oder schreiben Sie mir direkt.",
        btnOne: {
                url: "/contact",
                text: "Kontakt Aufnehmen",
                title: "Kontaktieren Sie mich",
                style: "secondary-full"
        },
        btnTwo: {
            url: "/showcase",
            text: "Arbeiten ansehen",
            title: "Blick auf die Referenzen",
            style: "primary"
        }
    },
    {
        sitename: "AboutMe",
        imgUrl: "/img/hero_aboutme.jpg",
        imgAlt: "René van Dinter",
        textBoxBg: true,
        headline: "Moin, ich bin René van Dinter",
        headSubline: "Finden Sie raus, wer hinter diesem Namen steckt",
        listHeadline: "Lesen Sie mehr zu meinen Qualifikationen und Werdegang:",
        list: [
            "- Meine Anfänge als Mediengestalter & Grafiker",
            "- Der Weg über das Webdesign zur Entwicklung",
            "- Heute: Shopware- & Web-Developer"
        ],
        textbox: "Was mich antreibt, ist Neugier und der stetige Wille weiterzulernen. Die digitale Welt steht nicht still – also halte ich mein Wissen aktuell und gehe mit der Zeit.",
        btnOne: {
            url: "/contact",
            text: "Kontakt Aufnehmen",
            title: "Kontaktieren Sie mich",
            style: "secondary-full"
        },
        btnTwo: {
            url: "/showcase",
            text: "Arbeiten ansehen",
            title: "Blick auf die Referenzen",
            style: "primary-light"
        }
    },
    {
        sitename: "Vita",
        imgUrl: "/img/hero_vita.jpg",
        imgAlt: "",
        textBoxBg: false,
        headline: "Auf die Plätze! Fertig! Los! Meine Vita Übersicht",
        headSubline: "Sehen Sie die Stationen meiner Laufbahn und weitere Informationen",
        textbox: "Auf dieser Seite finden Sie alle Wissenswerten Daten zu meiner Person und meinem Beruflichen Werdegang. Wo und mit wem habe ich gearbeitet, was waren meine Aufgaben, welche Qualifikationen habe ich mir erarbeitet.",
        btnOne: {
            url: "/contact",
            text: "Kontakt Aufnehmen",
            title: "Kontaktieren Sie mich",
            style: "secondary-full"
        },
        btnTwo: {
            url: "/showcase",
            text: "Arbeiten ansehen",
            title: "Blick auf die Referenzen",
            style: "primary-light"
        }
    },
    {
        sitename: "Showcase",
        imgUrl: "/img/hero_showcase.jpg",
        imgAlt: "",
        textBoxBg: false,
        headline: "Stöbern Sie doch mal durch meine Arbeiten",
        headSubline: "So können Sie sich ein besseres Bild von mir machen",
        textbox: "Im Laufe meiner Arbeit sind Projekte aus verschiedenen Bereichen entstanden – von Shopware-Entwicklungen über React/Next-Anwendungen bis hin zu Grafik- und Webdesign. Eine Auswahl stelle ich Ihnen hier vor.\n" +
            "\n" +
            "Aus Datenschutzgründen und um keine Rechte zu verletzen, kann ich nicht alle Arbeiten öffentlich zeigen. Auf Anfrage gebe ich Ihnen aber gern weitere Einblicke.",
        btnOne: {
            url: "/contact",
            text: "Kontakt Aufnehmen",
            title: "Kontaktieren Sie mich",
            style: "secondary-full"
        }
    },
    {
        sitename: "Contact",
        imgUrl: "/img/hero_contact.jpg",
        imgAlt: "",
        textBoxBg: false,

    },
    {
        sitename: "Angebot",
        imgUrl: "/img/hero_contact.jpg",
        imgAlt: "",
        textBoxBg: false,
    },
    {
        sitename: "Disclaimer",
        imgUrl: "/img/hero_imprint.jpg",
        imgAlt: "",
        textBoxBg: false,
    },
    {
        sitename: "Imprint",
        imgUrl: "/img/hero_imprint.jpg",
        imgAlt: "",
        textBoxBg: false,
    }
]

export const pageContent = [
    {
        sitename: "Home",
        section: [
            {
                name: "teaser",
                headline: "Moin und herzlich willkommen",
                subline: "Entwickler mit Designhintergrund – das Beste aus beiden Welten",
                textBox: "Ich baue Software, die ich selbst gern benutzen würde – seit über 15 Jahren. Heute liegt mein Schwerpunkt auf der Entwicklung von E-Commerce-Lösungen mit Shopware 6 (Plugins, Apps und Storefront-Themes) sowie modernen Web-Apps mit JavaScript, React und Next.js. Dazu PHP/Symfony, REST-APIs, Git und Docker.<br />Als gelernter Mediengestalter sehe ich, was Entwicklern leicht entgeht: Abstände, Lesbarkeit, den Moment, in dem ein Nutzer zögert. Deshalb baue ich Oberflächen gleich so, dass sie nicht erst nachgebessert werden müssen.<br />Was ich lerne, schreibe ich auf – im Blog und in meinen Dokus zu den Technologien, mit denen ich täglich arbeite.",
                imageUrl: "/img/rene-portrait.jpg",
                imageAlt: "René van Dinter, Shopware- und Web-Entwickler",
                // Foto statt Illustration: Karte mit Rundung/Schatten + KI-Kennzeichnung.
                imagePhoto: { width: 1365, height: 1024 },
                imageCaption: "KI-optimiert",
                imagePos: "",
            },
            {
                name: "contactinfo",
                headline: "Unter folgenden Daten können Sie Kontakt mit mir aufnehmen:",
                maillabel: "Mail:",
                mail: "info@rene-van-dinter.de",
                maillink: "mailto:info@rene-van-dinter.de?subject=Portfolio Kontakt",
                mailtitle: "info@rene-van-dinter.de",
                tellabel: "Tel.:",
                tel: "0174 / 93 27 538",
                tellink: "tel:+491749327538",
                teltitle: "0174 / 93 27 538",
                contactbtn: "Jetzt Schreiben",
                contactbtnlink: "/contact",
                contactbtntitle: "Kontaktieren Sie mich"
            },
            {
                name: "todos",
                cards: [
                    {
                        id: 1,
                        name: "Shopware-Erweiterungen",
                        boxtext: "Plugins, Apps und Storefront-Themes, die sich in Shopware einfügen, statt es nachzubauen – damit Updates und andere Erweiterungen weiter funktionieren. Von der Anforderung bis zur Anbindung externer Dienste per API.",
                        linktext: "Shopware-Projekte ansehen",
                        link: "/showcase#shopware"
                    },
                    {
                        id: 2,
                        // Geschützter Bindestrich (U+2011): „Web-Apps“ bricht nicht um.
                        name: "Fullstack-Plattformen & Web‑Apps",
                        boxtext: "Vom Frontend über REST-APIs und Datenbank bis zum eigenen Admin-Backend – mit Next.js, React, Node.js und SQL. Plattformen, die mit den Anforderungen wachsen, statt sie in ein fertiges System zu zwängen.",
                        linktext: "Wie diese Website entstand",
                        link: "/blog/fallstudie-portfolio-website"
                    },
                    {
                        id: 3,
                        name: "Design & UX",
                        boxtext: "Oberflächen, die nicht erst nachgebessert werden müssen – klar strukturiert, barrierefrei und auf jedem Gerät gut bedienbar. Gestaltung und Code aus einer Hand.",
                        linktext: "Gestaltung ansehen",
                        link: "/showcase#layouts"
                    },
                    {
                        id: 4,
                        name: "Produkt statt Projekt",
                        boxtext: "Gute Software ist weniger der Code als das Drumherum – Dokumentation, Tests, Wartbarkeit und klare Abstimmung im Team, wie ich sie aus Agentur und Teamleitung kenne. Deshalb entwickle ich jedes Projekt wie ein eigenes Produkt.",
                        linktext: "Fallstudien lesen",
                        link: "/blog?cat=Fallstudie"
                    }
                ]
            },
            {
                name: "moreinfo",
                boxes: [
                    {
                        id: 1,
                        name: "Sie sind an einer Zusammenarbeit mit mir interessiert?",
                        boxtext: "Dann schreiben Sie mich einfach an – wir vereinbaren einen Termin und lernen uns besser kennen.",
                        linktext: "Schreiben Sie mir",
                        link: "/contact",
                        linktitle: "Kontakt aufnehmen"
                    },
                    {
                        id: 2,
                        name: "Sie möchten gerne ein paar Referenzen sehen?",
                        boxtext: "Schauen Sie sich in meinem Showcase um, wenn Sie noch weitere Arbeiten von mir sehen wollen, kontaktieren Sie mich einfach.",
                        linktext: "Zum Showcase",
                        link: "/showcase",
                        linktitle: "Referenzen ansehen"
                    }
                ]
            }
        ]
    },
    {
        sitename: "AboutMe",
        section: [
            {
                name: "teaser",
                headline: "Entwickler mit dem Auge eines Mediengestalters",
                subline: "Shopware-Entwicklung, Frontend & moderne Web-Apps",
                textBox: "Mein Schwerpunkt liegt heute in der Entwicklung: Shopware-6-Plugins, -Apps und -Themes, dazu Frontends und Web-Apps mit JavaScript, React und Next.js.<br />Den Grundstein legte meine Ausbildung zum Mediengestalter für Digital und Print – vom Logo über die komplette Geschäftsausstattung bis zum Weblayout. Diese gestalterische Wurzel hilft mir bis heute, Oberflächen zu bauen, die technisch sauber und zugleich durchdacht sind.<br />In einer E-Commerce-Agentur war ich zudem als Teamleiter und Projektmanager tätig – mein Blick reicht also über die reine technische Umsetzung hinaus.",
                imageUrl: "/img/about_me.png",
                imageAlt: "René van Dinter telefoniert am Schreibtisch mit Laptop",
                imagePos: "",
            }
        ]
    },
    {
        sitename: "Contact",
        section: [
            {
                name: "teaser",
                headline: "Moin! Nehmen Sie doch einfach mal Kontakt mit mir auf.",
                subline: "Jedes Gespräch beginnt mit einem ersten Satz",
                textBox: "Sie haben Interesse daran, mich besser kennenzulernen, oder haben noch weitere Fragen?<br/>Dann geben Sie mir doch einfach Bescheid über einen meiner aufgelisteten Kanäle,<br/> ich werde mich dann schnellstmöglich bei Ihnen melden.<br/><br/>Mit dem hier dargestellten Kontaktformular<br/> können Sie mir auf direktem Wege eine Nachricht zukommen lassen."
            }
        ]
    },
    {
        sitename: "Angebot",
        section: [
            {
                name: "teaser",
                headline: "Drehen wir den Spieß um",
                subline: "Ihr Angebot an mich – ein Perspektivwechsel auf Augenhöhe",
                textBox: "Sie suchen jemanden wie mich? Dann beantworten Sie einmal die Fragen, die sonst ich beantworten müsste. Nur Firma und E-Mail sind Pflicht, alles andere ist freiwillig. Je mehr Sie verraten, desto konkreter kann ich antworten. Wer sich die Zeit nimmt, hebt sich schon beim ersten Kontakt ab."
            }
        ]
    }
]