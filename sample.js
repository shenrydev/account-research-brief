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
      text: [
        "Brindlemoor Cold Chain announced on February 10, 2026 that it has opened a new warehouse in Duluth, its third.",
        "The company raised $12 million in a Series B round to fund the expansion.",
        '"We expect to add 60 trucks over the next 18 months," said Odalys Fenwright, Chief Operating Officer.',
        "Marisol Quennell joined as Head of Data in January 2026.",
      ].join("\n"),
    },
  ];

  var api = { ACCOUNT: ACCOUNT, OFFER: OFFER, SOURCES: SOURCES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.AccountBriefSample = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
