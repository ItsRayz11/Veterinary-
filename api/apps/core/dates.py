"""Calendar steps such as "2 weeks" or "6 months"."""

import calendar
from datetime import date, timedelta

from django.db import models


class DateUnit(models.TextChoices):
    DAY = "day", "days"
    WEEK = "week", "weeks"
    MONTH = "month", "months"
    YEAR = "year", "years"


def add(start: date, n: int, unit: str) -> date:
    """`start` plus n units. The 31st plus one month is the last day of the next month."""
    if unit in (DateUnit.DAY, DateUnit.WEEK):
        return start + timedelta(days=n * (7 if unit == DateUnit.WEEK else 1))
    months = start.month - 1 + n * (12 if unit == DateUnit.YEAR else 1)
    year, month = start.year + months // 12, months % 12 + 1
    return date(year, month, min(start.day, calendar.monthrange(year, month)[1]))
