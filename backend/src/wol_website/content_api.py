from fastapi import APIRouter, HTTPException

from wol_website.content import content_dir, list_pages, page_file, render_page

router = APIRouter(prefix="/api/content")


@router.get("")
def read_pages() -> dict[str, list[dict]]:
    return {"pages": list_pages(content_dir())}


@router.get("/{path:path}")
def read_page(path: str) -> dict:
    file = page_file(content_dir(), path)
    if file is None:
        raise HTTPException(status_code=404, detail=f"No content page {path}")
    return render_page(file.read_text())
