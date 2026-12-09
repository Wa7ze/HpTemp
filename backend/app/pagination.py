"""Optional limit/offset pagination for list endpoints.

Backwards compatible: without `limit` the full list is returned as before.
The total row count is always sent in the X-Total-Count header.
"""
from fastapi import Query, Response


class Page:
    def __init__(
        self,
        limit: int | None = Query(None, ge=1, le=500),
        offset: int = Query(0, ge=0),
    ):
        self.limit = limit
        self.offset = offset

    def apply(self, query, response: Response):
        if self.limit is None:
            items = query.all()
            response.headers["X-Total-Count"] = str(len(items))
            return items
        # Count without the ORDER BY / eager-load joins
        total = query.order_by(None).enable_eagerloads(False).count()
        response.headers["X-Total-Count"] = str(total)
        return query.offset(self.offset).limit(self.limit).all()
