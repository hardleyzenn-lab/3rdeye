export const services = [
  {
    id: "automated-extended-reading",
    name: "Automated Extended Reading",
    amount: "7.77",
    currency: "USD",
    description: "A personalized digital reading with card and layout analysis.",
    fulfillment: "Digital reading prepared in your account.",
    readingAssignable: true
  },
  {
    id: "live-chat",
    name: "Live Chat",
    amount: "12.40",
    currency: "USD",
    description: "Ask about card and layout meanings and receive a brief overview.",
    fulfillment: "Reader will arrange the live chat.",
    readingAssignable: false
  },
  {
    id: "live-chat-extended-reading",
    name: "Live Chat + Extended Reading",
    amount: "17.77",
    currency: "USD",
    description: "A live chat combined with an extended reading for one card layout.",
    fulfillment: "Digital reading and live chat arranged by the reader.",
    readingAssignable: true
  },
  {
    id: "recorded-live-presentation",
    name: "Recorded Live Presentation",
    amount: "17.77",
    currency: "USD",
    description: "A recorded presentation with interpretation and card layouts.",
    fulfillment: "Video presentation prepared and added to your reading.",
    readingAssignable: true
  },
  {
    id: "live-reader",
    name: "Live Reader",
    amount: "77.77",
    currency: "USD",
    description: "A private live reading session with recording and questions.",
    fulfillment: "Reader will contact you to arrange the session.",
    readingAssignable: false
  }
];

export function getService(serviceId) {
  return services.find((service) => service.id === serviceId) || null;
}
