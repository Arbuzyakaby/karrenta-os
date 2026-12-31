//! KarrentaOS 8.0 — Native Rust Games (Snake & 2048).

use std::collections::VecDeque;

#[derive(serde::Serialize, serde::Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum Dir {
    Up,
    Down,
    Left,
    Right,
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct SnakeGame {
    pub width: i32,
    pub height: i32,
    pub body: VecDeque<(i32, i32)>,
    pub dir: Dir,
    pub food: (i32, i32),
    pub score: u32,
    pub over: bool,
    pub seed: u64,
}

impl Default for SnakeGame {
    fn default() -> Self {
        Self::new()
    }
}

impl SnakeGame {
    pub fn new() -> Self {
        let mut body = VecDeque::new();
        body.push_back((8, 7));
        body.push_back((7, 7));
        body.push_back((6, 7));
        Self {
            width: 16,
            height: 14,
            body,
            dir: Dir::Right,
            food: (12, 7),
            score: 0,
            over: false,
            seed: rand::random::<u64>() | 1,
        }
    }

    fn next_rand(&mut self) -> u64 {
        self.seed = self
            .seed
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        self.seed >> 16
    }

    pub fn set_dir(&mut self, d: Dir) {
        let opp = matches!(
            (self.dir, d),
            (Dir::Up, Dir::Down)
                | (Dir::Down, Dir::Up)
                | (Dir::Left, Dir::Right)
                | (Dir::Right, Dir::Left)
        );
        if !opp
            && !self.body.get(1).is_some_and(|&(x, y)| {
                let (hx, hy) = self.body[0];
                (x - hx, y - hy)
                    == match d {
                        Dir::Left => (-1, 0),
                        Dir::Right => (1, 0),
                        Dir::Up => (0, -1),
                        Dir::Down => (0, 1),
                    }
            })
        {
            self.dir = d;
        }
    }

    pub fn step(&mut self) {
        if self.over {
            return;
        }
        let &(hx, hy) = self.body.front().unwrap_or(&(0, 0));
        let next = match self.dir {
            Dir::Up => (hx, hy - 1),
            Dir::Down => (hx, hy + 1),
            Dir::Left => (hx - 1, hy),
            Dir::Right => (hx + 1, hy),
        };
        if next.0 < 0
            || next.1 < 0
            || next.0 >= self.width
            || next.1 >= self.height
            || (self.body.contains(&next) && self.body.back() != Some(&next))
        {
            self.over = true;
            return;
        }
        self.body.push_front(next);
        if next == self.food {
            self.score += 10;
            let empty: Vec<_> = (0..self.height)
                .flat_map(|y| (0..self.width).map(move |x| (x, y)))
                .filter(|c| !self.body.contains(c))
                .collect();
            if empty.is_empty() {
                self.over = true;
            } else {
                self.food = empty[self.next_rand() as usize % empty.len()];
            }
        } else {
            self.body.pop_back();
        }
    }
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct Game2048 {
    pub grid: [[u32; 4]; 4],
    pub score: u32,
    pub over: bool,
    pub seed: u64,
}

impl Default for Game2048 {
    fn default() -> Self {
        Self::new()
    }
}

impl Game2048 {
    pub fn new() -> Self {
        let mut g = Self {
            grid: [[0; 4]; 4],
            score: 0,
            over: false,
            seed: rand::random::<u64>() | 1,
        };
        g.spawn();
        g.spawn();
        g
    }

    fn next_rand(&mut self) -> u64 {
        self.seed = self.seed.wrapping_mul(6364136223846793005).wrapping_add(1);
        self.seed >> 16
    }

    fn spawn(&mut self) {
        let mut empty = Vec::new();
        for (r, row) in self.grid.iter().enumerate() {
            for (c, &cell) in row.iter().enumerate() {
                if cell == 0 {
                    empty.push((r, c));
                }
            }
        }
        if empty.is_empty() {
            return;
        }
        let (r, c) = empty[(self.next_rand() as usize) % empty.len()];
        self.grid[r][c] = if self.next_rand().is_multiple_of(10) {
            4
        } else {
            2
        };
    }

    fn slide_line(line: [u32; 4]) -> ([u32; 4], u32) {
        let mut vals: Vec<u32> = line.into_iter().filter(|&x| x != 0).collect();
        let mut out = [0u32; 4];
        let mut score = 0u32;
        let mut idx = 0;
        let mut i = 0;
        while i < vals.len() {
            if i + 1 < vals.len() && vals[i] == vals[i + 1] {
                let merged = vals[i] * 2;
                out[idx] = merged;
                score += merged;
                idx += 1;
                i += 2;
            } else {
                out[idx] = vals[i];
                idx += 1;
                i += 1;
            }
        }
        vals.clear();
        (out, score)
    }

    pub fn move_dir(&mut self, dir: Dir) -> bool {
        let before = self.grid;
        let mut gained = 0u32;
        match dir {
            Dir::Left => {
                for row in &mut self.grid {
                    let (n, s) = Self::slide_line(*row);
                    *row = n;
                    gained += s;
                }
            }
            Dir::Right => {
                for row in &mut self.grid {
                    let mut rev = *row;
                    rev.reverse();
                    let (mut n, s) = Self::slide_line(rev);
                    n.reverse();
                    *row = n;
                    gained += s;
                }
            }
            Dir::Up => {
                for c in 0..4 {
                    let col = [
                        self.grid[0][c],
                        self.grid[1][c],
                        self.grid[2][c],
                        self.grid[3][c],
                    ];
                    let (n, s) = Self::slide_line(col);
                    for r in 0..4 {
                        self.grid[r][c] = n[r];
                    }
                    gained += s;
                }
            }
            Dir::Down => {
                for c in 0..4 {
                    let mut col = [
                        self.grid[0][c],
                        self.grid[1][c],
                        self.grid[2][c],
                        self.grid[3][c],
                    ];
                    col.reverse();
                    let (mut n, s) = Self::slide_line(col);
                    n.reverse();
                    for r in 0..4 {
                        self.grid[r][c] = n[r];
                    }
                    gained += s;
                }
            }
        }
        if self.grid != before {
            self.score += gained;
            self.spawn();
            self.over = !self.can_move();
            true
        } else {
            self.over = !self.can_move();
            false
        }
    }

    fn can_move(&self) -> bool {
        for r in 0..4 {
            for c in 0..4 {
                if self.grid[r][c] == 0 {
                    return true;
                }
                if r + 1 < 4 && self.grid[r][c] == self.grid[r + 1][c] {
                    return true;
                }
                if c + 1 < 4 && self.grid[r][c] == self.grid[r][c + 1] {
                    return true;
                }
            }
        }
        false
    }
}
