# Browser checks

Every script that drives the running app imports `guard_live` from `live_guard.py` and calls it
before the first `goto`. It stops any write that does not name the sample data set, so a check
can never change live data. Write checks run with Sample data on, and their cleanup removes
only the rows that check created (the ids in the guard's `sent` list).
