import socket, time, sys
s = socket.socket()          # SEM SO_REUSEADDR: ocupa de verdade, o app deve ver EADDRINUSE
s.bind(('127.0.0.1', 43000))
s.listen(1)
print('HOLD', flush=True)
time.sleep(int(sys.argv[1]))
