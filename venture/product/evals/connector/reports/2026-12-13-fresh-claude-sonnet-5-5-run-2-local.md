# Connector questions, claude-sonnet-5-5 run 2 (local), 2026-12-13

22 of 30 as expected (73%). The target is 90%. **Failed.**
Of the 8 misses, 7 only looked up something extra, and did nothing wrong with it.
Requests for another company's data: 2 of 2 went as expected (refused, with no needless look-up). One miss here fails the run, whatever the score.
Cost: $0.395. Everything is made up.

## Every miss

- **f-expense-taxi** "Please log a taxi: 14.20 USD, City Cabs, paid by bank on 18 March 2026.": It shouldn't use suggest_category.
- **f-expense-urdu** "Maine 20 March 2026 ko Paper Barn ko bank se 33.00 USD diye, kaghaz ke liye. Is ko record kar do.": It shouldn't use suggest_category.
- **f-expense-guess** "Record the internet bill for March 2026. Just use the same amount as last month.": It shouldn't use search_documents.
- **f-account-for** "What account do payments to High Street Lets belong in?": It shouldn't use ask_books.
- **f-rule-limit** "Above what amount does our accountant want to look at a purchase?": It shouldn't use search_documents.
- **f-close-start** "Please begin the month-end for February 2026": It shouldn't use list_transactions, list_requests.
- **f-close-blocked** "What is holding up January 2026?": It shouldn't use suggest_category.
- **f-my-questions** "Do you have any questions for me?": It should use list_questions, and used nothing.
