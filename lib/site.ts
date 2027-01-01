import { tr } from "@/lib/t";

/** Words of the public feature and industry pages. Only things the app does today belong here. */
export interface SitePage { slug: string; name: string; title: string; intro: string; points: [string, string][]; also: string[] }

export const features = (): SitePage[] => [
  { slug: "daily-work", name: tr("Daily work"), title: tr("Every branch knows what to do today"), intro: tr("Opening routines, one-off jobs and decisions in one list, with each deadline in the branch's own time zone."), also: ["inspections", "people"], points: [
    [tr("Checklists people finish"), tr("Opening, closing and your own routines, with a manager's review where you want one.")],
    [tr("Tasks that repeat"), tr("Daily, weekly or monthly work appears by itself, and a task can wait until another is done.")],
    [tr("Decisions with a limit"), tr("Requests go to the right person by amount. Someone can cover while they're away, and nobody approves their own.")],
    [tr("Handover between shifts"), tr("The next shift reads what the last one left, and you can see who has read it.")],
    [tr("Problems that don't get lost"), tr("Tickets have a deadline by priority and move up a level when it passes.")]] },
  { slug: "inspections", name: tr("Inspections"), title: tr("See every branch to the same standard"), intro: tr("Score a visit, record what's wrong, and follow each fix until someone else has checked it."), also: ["daily-work", "reports"], points: [
    [tr("Your own templates"), tr("Weight each item, and mark the ones that fail the whole visit.")],
    [tr("Works without a signal"), tr("Answers and photos stay on the phone and are sent once you're back online.")],
    [tr("A fix is checked by someone else"), tr("The person who made the repair can't be the one who signs it off.")],
    [tr("Auditors from outside"), tr("Give an outside inspector access to inspections and nothing else.")]] },
  { slug: "purchasing", name: tr("Purchasing and stock"), title: tr("Know what was ordered, what came and what's left"), intro: tr("From a branch's request to the delivery at its door, with prices agreed once."), also: ["reports", "franchise"], points: [
    [tr("Request, approve, order, receive"), tr("Part deliveries are normal. What is still missing stays visible.")],
    [tr("Quotes side by side"), tr("Ask several suppliers, compare their answers and choose one.")],
    [tr("Suppliers see their own orders"), tr("They confirm dates and send invoices in their portal. An invoice that doesn't match is flagged.")],
    [tr("Stock at each branch"), tr("Counts, transfers and use are all kept, with a warning when something runs low.")],
    [tr("Goods sent back"), tr("Record what goes back and whether you got the credit or a replacement.")]] },
  { slug: "franchise", name: tr("Franchise and royalties"), title: tr("From first enquiry to monthly statement"), intro: tr("Keep partners, territories, agreements and what each one owes in one place."), also: ["reports", "purchasing"], points: [
    [tr("Enquiries from your website"), tr("A public form feeds your list of applicants, each with their checks and a decision.")],
    [tr("Territories and agreements"), tr("Reserve an area, sign, renew, transfer or end an agreement, and see renewals coming.")],
    [tr("Opening a branch"), tr("A plan for your industry, with steps that must be done before opening day.")],
    [tr("Royalties you can explain"), tr("Each statement shows the sales, the rule and the result. Partners can question one, and you can credit it.")],
    [tr("Month end"), tr("Close a month so its figures stay as they were.")]] },
  { slug: "people", name: tr("People"), title: tr("The right people, trained and on shift"), intro: tr("Roster, leave, training and hours, with access limited to what each person needs."), also: ["daily-work", "inspections"], points: [
    [tr("Roster and leave"), tr("Plan the week and decide leave where you can see who is already off.")],
    [tr("Training with proof"), tr("Courses with a quiz, paths for new starters, sessions in person and a certificate to print.")],
    [tr("Time clock to gross pay"), tr("People clock in from the app or a terminal. A second person approves the pay run before your payroll provider gets it.")],
    [tr("Starting and leaving"), tr("A list for each, so keys come back and access is closed.")],
    [tr("Access by branch"), tr("Limit anyone to a brand, a region or a branch. The database enforces it.")]] },
  { slug: "reports", name: tr("Reports"), title: tr("Compare branches and act on it"), intro: tr("Start from what needs attention, then build the report you need."), also: ["purchasing", "franchise"], points: [
    [tr("A start page by role"), tr("Each person sees what is late or waiting for them first.")],
    [tr("Build your own"), tr("Choose the area, columns, filters and a chart, and save it for others.")],
    [tr("Sent on a schedule"), tr("Have a report emailed every day, week or month.")],
    [tr("Take your data out"), tr("Download any report, or everything you have, whenever you want.")],
    [tr("Connect other systems"), tr("Use the API and signed webhooks to feed your own tools.")]] },
];

export const industries = (): SitePage[] => [
  { slug: "restaurants", name: tr("Restaurants and food"), title: tr("Run every kitchen to the same standard"), intro: tr("Food safety, deliveries and training for restaurants, cafés and takeaways with several locations."), also: ["inspections", "purchasing", "people"], points: [
    [tr("Food safety log"), tr("Record temperatures and cleaning. A reading out of range is shown at once.")], [tr("Opening and closing"), tr("The same routine at every location, on a phone in the kitchen.")],
    [tr("Deliveries"), tr("Check what arrives against the order and send back what isn't right.")], [tr("New starters"), tr("Hygiene training with an expiry date, so nobody works on an old certificate.")]] },
  { slug: "printing", name: tr("Printing"), title: tr("Keep jobs and machines moving"), intro: tr("For print and copy shops with several counters and shared machines."), also: ["purchasing", "daily-work", "reports"], points: [
    [tr("Jobs from order to handover"), tr("See which job is at which step, and what is late.")], [tr("Printers that report in"), tr("Machines can send their state, toner and paper level, so you hear before a customer does.")],
    [tr("Paper and toner in stock"), tr("Know what each shop holds and move it between shops.")], [tr("Servicing"), tr("A service opens its own job before it's due, and you see how long a machine was out of use.")]] },
  { slug: "retail", name: tr("Retail"), title: tr("The same promise in every shop"), intro: tr("For chains that need stock, campaigns and standards to match in every shop."), also: ["purchasing", "inspections", "reports"], points: [
    [tr("Returns"), tr("Record what came back, why, and what was done with it.")], [tr("Product notices"), tr("Tell the right shops to remove a product, and see which have done it.")],
    [tr("Campaigns"), tr("Send the plan and files once. Each shop shows its steps and results.")], [tr("Stock counts"), tr("Count by shop and see the difference.")]] },
  { slug: "education", name: tr("Education"), title: tr("Many centres, one way of working"), intro: tr("For tutoring, language and training centres with several sites."), also: ["people", "franchise", "daily-work"], points: [
    [tr("Groups and attendance"), tr("Keep each group's places and who came.")], [tr("Qualified trainers"), tr("See whose qualification is about to run out.")],
    [tr("Opening a centre"), tr("Follow the same plan each time, from lease to first class.")], [tr("Documents everyone has read"), tr("Publish a procedure and see who has confirmed it.")]] },
  { slug: "services", name: tr("Services"), title: tr("Know where every job stands"), intro: tr("For repair, cleaning and maintenance networks that work at the customer's place."), also: ["daily-work", "people", "purchasing"], points: [
    [tr("Jobs with a visit time"), tr("Assign a job, and see it start and finish.")], [tr("Contractors"), tr("Give outside people only their own jobs and quotes.")],
    [tr("Deadlines by priority"), tr("What is late moves up to the next person by itself.")], [tr("Hours worked"), tr("Time from each site goes into the same pay run.")]] },
];
