import math

import pytest
from hypothesis import given, strategies as st

from ghost_hands.core.coords import (
    DisplayGeometry,
    fit_image,
    glide_path,
    image_to_point,
    point_to_image,
)
from ghost_hands.core.errors import ErrorCode, ToolError

displays = st.builds(
    DisplayGeometry,
    width_pt=st.integers(640, 6016).map(float),
    height_pt=st.integers(480, 3384).map(float),
    origin_x=st.just(0.0),
    origin_y=st.just(0.0),
    backing_scale=st.sampled_from([1.0, 2.0, 3.0]),
)
caps = st.integers(256, 2560)


@given(displays, caps)
def test_fit_image_respects_cap_and_aspect(display, cap):
    image = fit_image(display, cap)
    assert max(image.width_px, image.height_px) <= max(cap, 1)
    assert image.width_px <= display.width_pt and image.height_px <= display.height_pt
    # Each side is the exact scaled size rounded to a whole pixel. (Aspect ratio can drift
    # on extreme displays because of that rounding; mapping uses per-axis scale, so clicks
    # stay correct. Hypothesis found this with a 5397x480 display.)
    factor = min(1.0, cap / max(display.width_pt, display.height_pt))
    assert abs(image.width_px - display.width_pt * factor) <= 0.5 or image.width_px == 1
    assert abs(image.height_px - display.height_pt * factor) <= 0.5 or image.height_px == 1


@given(displays, caps, st.data())
def test_any_image_pixel_maps_inside_the_display(display, cap, data):
    image = fit_image(display, cap)
    x = data.draw(st.floats(0, image.width_px, exclude_max=True))
    y = data.draw(st.floats(0, image.height_px, exclude_max=True))
    px, py = image_to_point(x, y, display, image)
    assert display.contains(px, py)


@given(displays, caps, st.data())
def test_round_trip_within_one_point(display, cap, data):
    image = fit_image(display, cap)
    x = data.draw(st.integers(0, image.width_px - 1))
    y = data.draw(st.integers(0, image.height_px - 1))
    px, py = image_to_point(x, y, display, image)
    assert point_to_image(px, py, display, image) == (x, y)
    # And the point lies within the pixel's footprint on screen, at most one pixel away.
    sx = display.width_pt / image.width_px
    assert abs(px - (x + 0.5) * sx) <= max(1.0, sx)


@given(displays, st.floats(allow_nan=True, allow_infinity=True), st.floats(allow_nan=True, allow_infinity=True))
def test_out_of_range_is_rejected_not_clamped(display, x, y):
    image = fit_image(display)
    inside = math.isfinite(x) and math.isfinite(y) and 0 <= x < image.width_px and 0 <= y < image.height_px
    if inside:
        image_to_point(x, y, display, image)
    else:
        with pytest.raises(ToolError) as err:
            image_to_point(x, y, display, image)
        assert err.value.code == ErrorCode.OUT_OF_BOUNDS


def test_retina_screenshot_is_in_points_not_pixels():
    # A 1512x982 point display at 2x is 3024x1964 pixels; the model sees at most 1280 wide.
    display = DisplayGeometry(1512, 982, backing_scale=2.0)
    image = fit_image(display)
    assert (image.width_px, image.height_px) == (1280, 831)
    px, _ = image_to_point(640, 400, display, image)
    assert 755 < px < 757  # the centre of the screen in points, not 1512


@given(
    st.tuples(st.floats(0, 3000), st.floats(0, 2000)),
    st.tuples(st.floats(0, 3000), st.floats(0, 2000)),
    st.floats(0.01, 1.0),
)
def test_glide_ends_exactly_on_target(start, end, duration):
    path = glide_path(start, end, duration)
    assert path[-1] == end
    assert len(path) >= 1


@given(
    st.tuples(st.floats(0, 1511), st.floats(0, 981)),
    st.tuples(st.floats(0, 1511), st.floats(0, 981)),
)
def test_glide_stays_on_screen_and_on_its_own_route(start, end):
    from ghost_hands.core.coords import distance_to_path, glide_duration

    display = DisplayGeometry(1512, 982)
    path = glide_path(start, end, glide_duration(start, end), bounds=display)
    assert path[-1] == end
    for p in path:
        assert display.contains(*p) or p == end
    # Every posted point is on the route, so the user-movement check never fires on our own motion.
    route = [start, *path]
    for p in path:
        assert distance_to_path(p, route) < 1e-6


@given(st.tuples(st.floats(0, 3000), st.floats(0, 2000)), st.tuples(st.floats(0, 3000), st.floats(0, 2000)))
def test_glide_duration_is_unhurried_and_bounded(a, b):
    from ghost_hands.core.coords import glide_duration

    assert 0.55 <= glide_duration(a, b) <= 1.3


@given(
    st.tuples(st.floats(0, 3000), st.floats(0, 2000)),
    st.tuples(st.floats(0, 3000), st.floats(0, 2000)),
    st.integers(1, 300),
)
def test_drag_path_is_straight_and_ends_on_target(start, end, steps):
    from ghost_hands.core.coords import distance_to_path, drag_path

    path = drag_path(start, end, steps)
    assert len(path) == steps
    assert path[-1] == end
    # Every point lies on the segment, so the dragged item never strays off the line.
    for p in path:
        assert distance_to_path(p, [start, end]) < 1e-6
