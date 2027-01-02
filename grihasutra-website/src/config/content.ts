import {
  Building2,
  Users,
  BedDouble,
  IdCard,
  IndianRupee,
  Wallet,
  ShieldCheck,
  ReceiptText,
  Bell,
  ChartColumn,
  MapPin,
  UserRound,
} from "lucide-react";
import { brand, owner, tenant } from "./site";
export const features = [
  [
    Building2,
    "properties",
    "Property Management",
    "Keep every location and its rooms together.",
    "Switch between properties without mixing up similar room numbers. Start with a property overview, then look up the rooms and people at that address.",
    "Lakeview PG",
    "12 rooms",
  ],
  [
    Users,
    "tenants",
    "Tenant Management",
    "Find a resident’s details and current stay.",
    "Keep tenant information, status and bed allocation together. When someone asks about a room change, check their current assignment first.",
    "Asha R.",
    "Active stay",
  ],
  [
    BedDouble,
    "beds",
    "Room and Bed Management",
    "See which beds are available before a move-in.",
    "Check occupancy bed by bed, even in shared rooms. Allocate an open bed and keep the room record aligned with the tenant’s stay.",
    "Room 204",
    "2 of 2 occupied",
  ],
  [
    IdCard,
    "kyc",
    "KYC Management",
    "See whose identity checks still need attention.",
    "Organise verification information alongside the tenant record. Review the KYC status during check-in and follow up on outstanding details.",
    "Identity review",
    "Pending",
  ],
  [
    IndianRupee,
    "rent",
    "Rent Management",
    "Track dues and work out part-month rent.",
    "Check the amount due for each stay and compare it with recorded payments. Use pro-rated calculations when a resident moves in partway through a month.",
    "June rent",
    "₹4,500 paid",
  ],
  [
    Wallet,
    "finances",
    "Financial Management",
    "Review rent, deposits and Pay & Stay records.",
    "Review a property’s financial overview before following up on dues. Keep payment records and deposits distinct, including when working with Pay & Stay.",
    "June collections",
    "₹1,80,000",
  ],
  [
    ShieldCheck,
    "deposits",
    "Security Deposit Management",
    "Keep deposit amounts separate from rent.",
    "Look up the original deposit against a stay at move-out. This helps both sides discuss the recorded amount without searching old messages.",
    "Deposit held",
    "₹10,000",
  ],
  [
    ReceiptText,
    "payments",
    "Payment Tracking",
    "Match each payment to a stay.",
    "Review the amount and status of a payment before sending a reminder. Follow the record back to the right property, room and tenant.",
    "June balance",
    "₹0",
  ],
  [
    Bell,
    "notifications",
    "Tenant Notifications",
    "Share important property updates with residents.",
    "Send notices about everyday changes such as a maintenance visit. WhatsApp notifications are available where configured and supported.",
    "Water supply check",
    "Friday, 10 am",
  ],
  [
    ChartColumn,
    "reports",
    "Dashboard and Reports",
    "Review occupancy and collections together.",
    "Start with a property summary, compare occupied beds with capacity and check tenant and financial records to plan follow-ups.",
    "Beds occupied",
    "22 of 24",
  ],
] as const;
export const resident = [
  [MapPin, "Accommodation", "Check the property linked to your current stay."],
  [
    BedDouble,
    "Room and bed",
    "Confirm the room number and bed assigned to you.",
  ],
  [
    IndianRupee,
    "Rent",
    "Look up the rent recorded for your stay and the period it covers.",
  ],
  [
    ReceiptText,
    "Payments",
    "Review payment amounts and status before asking about a balance.",
  ],
  [
    Bell,
    "Notifications",
    "Catch up on property notices, from maintenance visits to service updates.",
  ],
  [
    UserRound,
    "Account",
    "Check the personal details associated with your account.",
  ],
] as const;
export const steps = [
  [
    Building2,
    "Set up your property",
    "Add property details in " +
      owner +
      ". Keep each location separate so Room 204 always belongs to the right building.",
  ],
  [
    BedDouble,
    "Add tenants and manage rooms",
    "Organise rooms by bed, check availability and assign each resident a place. Record stay details and review KYC status.",
  ],
  [
    Wallet,
    "Manage daily operations",
    "Track rent, record deposits and payments, and send notices. Residents can check their own stay and payment details in " +
      tenant +
      ".",
  ],
] as const;
export const challenges = [
  [
    "Is there a bed free tonight?",
    "Check room availability and occupied beds before offering a place.",
  ],
  [
    "Where are the check-in details?",
    "Find the tenant record, assigned bed and KYC status together.",
  ],
  [
    "Was that rent or a deposit?",
    "Track payments against rent and keep the security deposit separate.",
  ],
  [
    "Who needs to know about repairs?",
    "Share property notices with tenants without keeping a separate contact list.",
  ],
];
export const faq = {
  General: [
    [
      "What is " + brand + "?",
      brand +
        " is PG and hostel management software that connects property operations with the information residents need during their stay.",
    ],
    [
      "Who can use it?",
      "Individual PG owners, hostel operators and property managers use " +
        owner +
        ". Residents at managed properties use " +
        tenant +
        ".",
    ],
    [
      "What problems does it solve?",
      "It brings scattered room lists, tenant records, rent entries and notices together so you can answer everyday questions without checking several registers.",
    ],
  ],
  Owners: [
    [
      "Can I manage multiple PG properties?",
      "Yes. Keep each location’s rooms and tenants organised under its own property record in " +
        owner +
        ".",
    ],
    [
      "Can I manage rooms and beds?",
      "Yes. Review occupancy, find an available bed and assign it to a tenant, including in shared rooms.",
    ],
    [
      "Can I track tenant information?",
      "Yes. Review tenant details, current stay, room allocation and the status of KYC checks.",
    ],
    [
      "Can I manage security deposits?",
      "Yes. Record deposits against a stay and review them separately from recurring rent.",
    ],
    [
      "How does rent tracking work?",
      "Compare rent due with payments recorded for the stay. For partial months, the amount depends on the month and configured billing rules.",
    ],
  ],
  Tenants: [
    [
      "What can tenants access?",
      tenant +
        " shows stay information, rent, payment records, notices and account details. Ask your property manager about access.",
    ],
    [
      "Can I view accommodation details?",
      "Yes. Check the property, room and bed linked to your stay. Contact your manager if the assignment looks wrong.",
    ],
    [
      "Can I access payment information?",
      "Yes. You can review recorded payments and rent information. Ask the property manager to clarify any difference with your own records.",
    ],
  ],
  Platform: [
    [
      "Is there a separate owner application?",
      owner +
        " gives owners and managers a view of their properties, tenants and finances.",
    ],
    [
      "Is there a tenant application?",
      tenant +
        " gives residents a separate view of their own accommodation and updates.",
    ],
    [
      "How can I request a demonstration?",
      "Choose Get Started and tell us the number of properties and beds you manage, along with what you’d like to see.",
    ],
    [
      "How can I contact the team?",
      "Open Contact and choose the enquiry type that best fits your question. Leave out identity documents and payment credentials.",
    ],
  ],
};
export const about = [
  [
    "Why we built " + brand,
    "A bed change can affect a room list, a tenant record and a rent calculation. When each lives in a separate register, even a simple question can take several calls.",
  ],
  [
    "Our vision",
    "Make PG and hostel management easier to organise and accessible to operators across India, from a single house to multiple buildings.",
  ],
  [
    "Our mission",
    "Connect owners and residents through the everyday details they share, from a first bed assignment to a final rent record.",
  ],
  [
    "Our approach",
    "Start with one practical question at a time. Owners need to know which beds are free. Residents need to know which bed is theirs. We design each view around the person using it.",
  ],
];
