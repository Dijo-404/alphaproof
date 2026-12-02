from common import label, mean_tick


def test_mean_tick_floors_negative():
    assert mean_tick(-601) == -2
    assert mean_tick(-600) == -1
    assert mean_tick(599) == 0


def test_label_strict_threshold():
    assert label(0, 11, 10, "up") == 1
    assert label(0, 10, 10, "up") == 0
    assert label(0, -11, 10, "down") == 1
    assert label(0, -10, 10, "down") == 0
