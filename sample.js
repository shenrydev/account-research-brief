// The built-in example. The company, the people, the numbers and every
// sentence below are made up. They are here to show what the tool does,
// and they describe no real business.
(function (root) {
  "use strict";

  var ACCOUNT = "Brindlemoor Cold Chain (made-up example)";

  var OFFER = {
    sell: "Route planning software for refrigerated delivery fleets. A made-up example offer.",
    buyers: "Operations and revenue leaders at regional food distributors that run 50 to 500 trucks.",
  };

  var SOURCES = [
    {
      name: "Rep notes",
      date: "2026-03-03",
      text: [
        "Call with Teodor Vasska, VP of Revenue Operations, on March 3, 2026.",
        "They are migrating off a legacy dispatch system and want it gone by Q3 2026.",
        "Dispatchers still plan routes manually in a spreadsheet every morning, which takes about 3 hours.",
        "Teodor said late deliveries rose to 9% last quarter.",
        "He asked what an integration with their CRM would involve.",
        "Budget owner is unclear. He mentioned the COO signs anything over $50,000.",
      ].join("\n"),
    },
    {
      name: "CRM row",
      date: "2026-03-03",
      text: [
        "Account: Brindlemoor Cold Chain",
        "Industry: Refrigerated food distribution",
        "Employees: 420 employees",
        "Fleet: 180 trucks",
        "Region: Upper Midwest",
        "Website: brindlemoor.example",
        "Phone: 555-0142",
        "Primary contact: Teodor Vasska - VP of Revenue Operations",
        "Last activity: 2026-03-03",
      ].join("\n"),
    },
    {
      name: "Company site, About page",
      text: [
        "Brindlemoor Cold Chain is a regional distributor of chilled and frozen food for independent grocers.",
        "We deliver to 1,200 stores across 4 states from 3 warehouses.",
        "Founded in 2009, we are still family owned.",
        "We are hiring 25 drivers and two dispatch planners this spring.",
      ].join("\n"),
    },
    {
      name: "Press release",
      date: "2026-02-10",
      text: [
        "Brindlemoor Cold Chain announced on February 10, 2026 that it has opened a new warehouse in Duluth, its third.",
        "The company raised $12 million in a Series B round to fund the expansion.",
        '"We expect to add 60 trucks over the next 18 months," said Odalys Fenwright, Chief Operating Officer.',
        "Marisol Quennell joined as Head of Data in January 2026.",
      ].join("\n"),
    },
  ];

  // A second made-up company, for the batch example. Its dates are written
  // as numbers on purpose, to show how a date that could be read two ways
  // is marked. The About page of the first company has no date on purpose.
  var SECOND = {
    ACCOUNT: "Quillhaven Print Works (made-up example)",
    SOURCES: [
      {
        name: "Call notes",
        date: "2026-12-10",
        text: [
          "Spoke with Ilse Dromgoole, Head of Operations, on 09/12/2026.",
          "Their print scheduling software contract is up for renewal on 28/02/2027.",
          "They run 14 presses across 2 sites and complain about manual job tickets.",
          "A new CFO joined in November 2026.",
        ].join("\n"),
      },
      {
        name: "Trade article",
        date: "2026-06-15",
        text: [
          "Quillhaven Print Works is a commercial printer serving regional publishers.",
          "The company announced a new packaging line on 06/05/2026.",
          "It plans to hire 30 staff by 2027.",
        ].join("\n"),
      },
    ],
  };

  var api = { ACCOUNT: ACCOUNT, OFFER: OFFER, SOURCES: SOURCES, SECOND: SECOND };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.AccountBriefSample = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
